import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createStudioBspDemo } from '../src/lib/goldsrc-assets/studio-bsp.mjs'
import { createDemoStudioWad } from '../src/lib/goldsrc-assets/studio-wad.mjs'
import { packStock, scanStockTar, stockRuntimePath, verifyStock } from './pack-stock-goldsrc-assets.mjs'

const changeNames = (input, a, b) => {
  const bsp = Buffer.from(input), origin = bsp.readInt32LE(20)
  for (const [i, name] of [a, b].entries()) {
    const at = origin + bsp.readInt32LE(origin + 4 + i * 4)
    bsp.fill(0, at, at + 16)
    bsp.write(name, at)
  }
  return bsp
}
function replaceDirectory(input, names, firstPixel = 1) {
  const wad = Buffer.from(input)
  const directory = wad.readInt32LE(8)
  for (const [i, name] of names.entries()) {
    const dir = directory + i * 32, offset = wad.readInt32LE(dir)
    wad[dir + 12] = 67
    for (const p of [dir + 16, offset]) {
      wad.fill(0, p, p + 16)
      wad.write(name, p)
    }
    wad[offset + wad.readUInt32LE(offset + 24)] = firstPixel + i
  }
  return wad
}
function wadEntries(wad) {
  const dir = wad.readInt32LE(8), count = wad.readInt32LE(4), list = []
  for (let i = 0; i < count; i++) {
    const p = dir + i * 32, at = wad.readInt32LE(p), length = wad.readInt32LE(p + 4)
    list.push({ name: wad.toString('latin1', p + 16, p + 32).split('\0')[0], bytes: wad.subarray(at, at + length) })
  }
  return list
}
async function escapeTree(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'goldsrc-stock-test-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  return root
}

test('stock pack uses exact BSP texture references, mod precedence and deterministic miptex bytes', async (t) => {
  const root = await escapeTree(t), src = path.join(root, 'input')
  for (const x of ['cstrike/maps', 'cstrike/models', 'valve/models', 'valve/gfx/env'])
    await mkdir(path.join(src, x), { recursive: true })
  const names = ['+0DEMO', '+ADEMO']
  const preferred = replaceDirectory(createDemoStudioWad(), names, 4)
  const lower = replaceDirectory(createDemoStudioWad(), names, 1)
  await writeFile(path.join(src, 'cstrike/maps/de_fixture.bsp'), changeNames(createStudioBspDemo(), ...names))
  await writeFile(path.join(src, 'cstrike/tiles.wad'), preferred)
  await writeFile(path.join(src, 'valve/tiles.wad'), lower)
  await writeFile(path.join(src, 'cstrike/trim.wad'), lower)
  await writeFile(path.join(src, 'cstrike/models/CaseProp.MDL'), 'mod')
  await writeFile(path.join(src, 'valve/models/CaseProp.MDL'), 'base')
  await writeFile(path.join(src, 'valve/gfx/env/skyUP.tga'), 'sky')
  await writeFile(path.join(src, 'cstrike/models/autoexec.cfg'), 'not shipped')
  await mkdir(path.join(src, 'cstrike/wads'))
  await writeFile(path.join(src, 'cstrike/wads/nonroot.wad'), lower)
  await writeFile(path.join(src, 'cstrike/not-textures.wad'), 'not WAD3')
  const a = path.join(root, 'a'), b = path.join(root, 'b')
  await packStock({ sourceDir: src, out: a })
  await packStock({ sourceDir: src, out: b })
  const expected = JSON.parse(await readFile(path.join(a, 'manifest.json')))
  assert.ok(expected.maps.de_fixture.sha256.match(/^[a-f0-9]{64}$/))
  assert.deepEqual(Object.keys(expected.files), ['gfx/env/skyup.tga','maps/de_fixture.bsp','maps/de_fixture.wad','models/caseprop.mdl','wads/tiles.wad','wads/trim.wad'])
  assert.deepEqual(await readFile(path.join(a, 'manifest.json')), await readFile(path.join(b, 'manifest.json')))
  assert.equal(await readFile(path.join(a, 'models/caseprop.mdl'), 'utf8'), 'mod')
  const subset = await readFile(path.join(a, 'maps/de_fixture.wad'))
  assert.deepEqual(subset, await readFile(path.join(b, 'maps/de_fixture.wad')))
  assert.deepEqual(wadEntries(subset), wadEntries(preferred).slice(0, 2))
  assert.deepEqual((await verifyStock(a, { requireWads: true })).files, 6)
  assert.deepEqual(Object.keys(expected.wads), ['tiles.wad','trim.wad'])
  assert.deepEqual(expected.wads['tiles.wad'], {
    path: 'wads/tiles.wad', sha256: createHash('sha256').update(preferred).digest('hex'),
  })
  assert.deepEqual(await readFile(path.join(a, 'wads/tiles.wad')), preferred)
  assert.deepEqual(await readFile(path.join(a, 'wads/tiles.wad')), await readFile(path.join(b, 'wads/tiles.wad')))
  await writeFile(path.join(a, 'maps/de_fixture.bsp'), Buffer.alloc(expected.files['maps/de_fixture.bsp'].bytes))
  await assert.rejects(verifyStock(a), /hash differs/)
})

test('asset paths reject traversal, symlinks, unsigned wrong sources and invalid candidates', async (t) => {
  for (const unsafe of ['../map.bsp','/maps/map.bsp','maps/../map.bsp','maps/%2fmap.bsp','maps/map.bsp?x','maps/map.exe','sound\\x.wav','cstrike/config.cfg'])
    assert.equal(stockRuntimePath(unsafe), null)
  const root = await escapeTree(t)
  const asset = path.join(root, 'asset')
  await mkdir(asset)
  await writeFile(path.join(asset, 'good.bin'), 'data')
  const archive = path.join(root, 'good.tar.xz')
  assert.equal(spawnSync('tar', ['-cJf', archive, '-C', asset, 'good.bin']).status, 0)
  const names = []
  await scanStockTar(archive, {
    candidate: name => ({ name, limit: 32 }),
    write: (record, data) => { names.push([record.name, String(data)]) },
  })
  assert.deepEqual(names, [['good.bin', 'data']])
  await symlink('good.bin', path.join(asset, 'symlink'))
  const attack = path.join(root, 'bad.tar.xz')
  assert.equal(spawnSync('tar', ['-cJf', attack, '-C', asset, 'symlink']).status, 0)
  await assert.rejects(scanStockTar(attack, { candidate: () => ({ limit: 32 }), write: () => assert.fail() }), /not a regular file/)
  const traversal = path.join(root, 'trav.tar.xz')
  assert.equal(spawnSync('tar', ['-cJf', traversal, '--transform=s|^good|../good|', '-C', asset, 'good.bin']).status, 0)
  await assert.rejects(scanStockTar(traversal, { candidate: () => null, write: () => assert.fail() }), /unsafe tar/)
  await assert.rejects(packStock({ valve: archive, cstrike: archive, out: path.join(root, 'unverified') }), /SHA-256 differs/)
})

test('generic WAD verification rejects malicious declarations and invalid data even with an updated hash', async (t) => {
  const root = await escapeTree(t), src = path.join(root, 'input'), out = path.join(root, 'out')
  await mkdir(path.join(src, 'cstrike/maps'), { recursive: true })
  const names = ['+0DEMO', '+ADEMO']
  const wad = replaceDirectory(createDemoStudioWad(), names)
  await writeFile(path.join(src, 'cstrike/maps/de_fixture.bsp'), changeNames(createStudioBspDemo(), ...names))
  await writeFile(path.join(src, 'cstrike/tiles.wad'), wad)
  await packStock({ sourceDir: src, out })
  const manifestPath = path.join(out, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath))
  const original = manifest.wads['tiles.wad']
  manifest.wads['tiles.wad'] = { ...original, path: '../tiles.wad' }
  await writeFile(manifestPath, JSON.stringify(manifest))
  await assert.rejects(verifyStock(out, { requireWads: true }), /invalid original WAD declaration/)
  const malformed = Buffer.from(wad)
  malformed.writeInt32LE(-500, malformed.readInt32LE(8) + 32)
  manifest.wads['tiles.wad'] = { ...original, sha256: createHash('sha256').update(malformed).digest('hex') }
  await writeFile(manifestPath, JSON.stringify(manifest))
  await writeFile(path.join(out, 'wads/tiles.wad'), malformed)
  await assert.rejects(verifyStock(out, { requireWads: true }), /WAD3 lump bounds/)
  const mapOnly = path.join(root, 'map-only')
  await packStock({ sourceDir: src, out: mapOnly, mapOnly: true })
  await assert.rejects(verifyStock(mapOnly, { requireWads: true }), /missing or invalid generic WAD/)
})
