import test from 'node:test'
import assert from 'node:assert/strict'
import { collectDrop, collectEntries } from '../src/vendor/cs-viewer/local-assets/drop.ts'
import { fillExternalMapTextures, worldspawnWadNames } from '../src/vendor/cs-viewer/local-assets/map-textures.ts'
import { LocalAssetSource, MAX_ASSET_FILES, normalizeAssetPath, replayMapName } from '../src/vendor/cs-viewer/local-assets/source.ts'
import { parseBsp } from '../src/vendor/cs-viewer/bsp/parser.ts'
import { readMipTexture, Wad } from '../src/vendor/cs-viewer/bsp/miptex.ts'

const raw = (path, value, size = 1) => ({
  name: path.split('/').at(-1),
  webkitRelativePath: path,
  size,
  reads: 0,
  async arrayBuffer() { this.reads++; return Uint8Array.of(value).buffer }
})
const asBytes = (name, buffer) => new File([buffer], name)

test('asset keys normalize client separators and case, not URL or traversal inputs', async () => {
  assert.equal(normalizeAssetPath('CSTRIKE\\GFX\\Env\\GreenLF.TGA'), 'cstrike/gfx/env/greenlf.tga')
  for (const bad of ['', '/maps/a.bsp', '\\maps\\a.bsp', 'maps/../a.bsp', 'maps/./a.bsp', 'maps//a.bsp',
    'C:\\maps\\a.bsp', 'https://other.invalid/maps/a.bsp', 'maps/a.bsp#x', 'maps/a.bsp?q', 'maps/%2e%2e/a.bsp', 'maps/a\0.bsp']) {
    assert.equal(normalizeAssetPath(bad), null, bad)
  }
  assert.equal(replayMapName('De_Inferno.BSP'), 'de_inferno')
  assert.throws(() => replayMapName('../de_inferno'), /valid GoldSrc map/)
  assert.throws(() => replayMapName('http://other.invalid/evil'), /valid GoldSrc map/)
  await assert.rejects(new LocalAssetSource([]).read('../private.wad'), /Invalid local asset path/)
})

test('directory asset pairing is lazy, lower-case, scoped and respects mod then base', async () => {
  const local = raw('Install/CSTRIKE/Maps/de_Inferno.BSP', 17)
  const base = raw('Install/valve/maps/de_inferno.bsp', 11)
  const sky = raw('Install/VALVE/gfx/env/ZZft.TGA', 9)
  const model = raw('Install/cstrike/models/player/urban/urban.mdl', 28)
  const audio = raw('Install/cstrike/sound/player/Step1.WAV', 58)
  const ignored = raw('Install/MyPasswords.txt', 74)
  const reader = new LocalAssetSource([base, sky, local, model, audio, ignored])
  assert.equal(reader.fileCount, 4)
  assert.equal(local.reads, 0)
  assert.deepEqual([...await reader.read('maps/DE_INFERNO.bsp')], [17])
  assert.deepEqual([...await reader.read('gfx/env/zzFT.tga')], [9])
  assert.deepEqual([...await reader.read('models/player/urban/urban.mdl')], [28])
  assert.deepEqual([...await reader.read('sound/player/step1.wav')], [58])
  assert.equal(base.reads, 0)
  assert.equal(ignored.reads, 0)
  const another = new LocalAssetSource([])
  assert.equal(await another.read('maps/de_inferno.bsp'), null)
  assert.deepEqual(another.unresolved, ['maps/de_inferno.bsp'])
  assert.deepEqual(reader.unresolved, [])
})

test('loose files are supported; equally ranked duplicates do not resolve arbitrarily', async () => {
  const a = raw('One/cstrike/maps/test.bsp', 1)
  const b = raw('Two/CSTRIKE/maps/Test.BSP', 2)
  const loose = raw('test.bsp', 3)
  const biggerThanCap = raw('Install/cstrike/sound/huge.wav', 0, 17 * 1024 * 1024)
  assert.equal(await new LocalAssetSource([a, b]).read('maps/test.bsp'), null)
  assert.deepEqual([...await new LocalAssetSource([a, b, loose]).read('maps/test.bsp')], [3])
  await assert.rejects(new LocalAssetSource([biggerThanCap]).read('sound/huge.wav'), /processing limit/)
  assert.equal(biggerThanCap.reads, 0)
  function* many() { for (let i=0; i <= MAX_ASSET_FILES; i++) yield a }
  assert.throws(() => new LocalAssetSource(many()), /at most 32,000/)
})

test('folder drop reads every directory batch and preserves the browser directory tree', async () => {
  const file = (name, n) => ({
    name, isFile: true, isDirectory: false,
    file(resolve) { resolve(asBytes(name, Uint8Array.of(n))) }
  })
  const folder = (name, batches) => ({
    name, isFile: false, isDirectory: true,
    createReader() {
      let i = 0
      return { readEntries(resolve) { resolve(batches[i++] ?? []) } }
    }
  })
  const entry = folder('Install', [[folder('cstrike', [[folder('maps', [[file('x.bsp',1)], [file('y.bsp',2)]])]])]])
  const items = await collectEntries([entry])
  assert.deepEqual(items.map(item => item.path), ['Install/cstrike/maps/x.bsp', 'Install/cstrike/maps/y.bsp'])
  assert.deepEqual([...await new LocalAssetSource(items).read('maps/y.bsp')], [2])
  const dropped = await collectDrop({ items: [], files: [asBytes('a.bsp', Uint8Array.of(9))] })
  assert.deepEqual([...await new LocalAssetSource(dropped).read('maps/a.bsp')], [9])
})

/** Tiny authored texture, nothing taken from the game. */
function wadFixture() {
  const mip = Buffer.alloc(40 + 64 + 16 + 4 + 1 + 2 + 768)
  mip.write('{brick', 0, 'ascii')
  mip.writeUInt32LE(8,16); mip.writeUInt32LE(8,20)
  ;[40,104,120,124].forEach((value,i) => mip.writeUInt32LE(value,24+i*4))
  mip[41] = 255
  mip.writeUInt16LE(256,125)
  mip.set([11,22,33],127)
  const wad = Buffer.alloc(12 + mip.length + 32)
  wad.write('WAD3',0,'ascii'); wad.writeInt32LE(1,4); wad.writeInt32LE(12+mip.length,8)
  mip.copy(wad,12)
  const dir=12+mip.length
  wad.writeInt32LE(12,dir); wad.writeInt32LE(mip.length,dir+4); wad.writeInt32LE(mip.length,dir+8)
  wad[dir+12]=0x43; wad.write('{brick',dir+16,'ascii')
  return wad
}

test('worldspawn WADs are read by basename; external texture and mask hydrate locally', async () => {
  const quoted = 'C:\\Game\\cstrike\\A.WAD;D:\\nope\\a.WAD;/usr/old/B.WAD;http://bad.invalid/e%20v.wad;'
  assert.deepEqual(worldspawnWadNames(quoted), ['a.wad','b.wad'])
  const source = new LocalAssetSource([asBytes('a.wad', wadFixture())])
  const bsp = {
    entities: [{ classname:'worldspawn', wad: quoted }],
    textures: [{ name: '{BRICK', width:8, height:8, pixels:null }, { name:'not-found', width:8,height:8,pixels:null }]
  }
  assert.deepEqual(await fillExternalMapTextures(bsp,'map',source), ['not-found'])
  assert.deepEqual([...bsp.textures[0].pixels.slice(0,8)], [11,22,33,255,0,0,0,0])
  assert.equal(bsp.textures[1].pixels, null)
})

test('malformed local binary bounds fail early; WAD lookups cannot read neighboring lumps', () => {
  assert.throws(() => parseBsp(new Uint8Array(4)), /truncated/)
  const bsp = Buffer.alloc(4 + 15*8)
  bsp.writeInt32LE(30,0); bsp.writeInt32LE(3000,4); bsp.writeInt32LE(20,8)
  assert.throws(() => parseBsp(bsp), /outside the file/)
  assert.throws(() => readMipTexture(new Uint8Array(4),0), /truncated/)
  const bad = wadFixture(); bad.writeInt32LE(8,8)
  assert.throws(() => new Wad(bad), /Invalid WAD3/)
  const cross = wadFixture(); cross.writeInt32LE(70,cross.readInt32LE(8)+4)
  assert.throws(() => new Wad(cross).get('{brick'), /outside its data/)
})
