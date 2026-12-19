import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createReplayStockSource } from '../src/lib/goldsrc-assets/replay-stock-source.ts'
import { LocalAssetSource } from '../src/vendor/cs-viewer/local-assets/source.ts'

const paths = ['maps/de_dust.bsp','maps/de_dust.wad','cstrike.wad','models/player.mdl','gfx/env/duskyft.tga','sound/radio/yes.wav']
const manifest = { version:1, maps:{de_dust:{bsp:paths[0],wad:paths[1]}},files:Object.fromEntries(paths.map(key=>[key,{bytes:1}])) }
const file = (name, value) => ({name,size:1,arrayBuffer:async()=>Uint8Array.of(value).buffer})
function session(files=[], overrides={}) {
  const calls = [], modes = [], controller = new AbortController()
  const api = {
    async loadStockManifest(signal) { assert.equal(signal,controller.signal); calls.push('manifest'); return manifest },
    async readStockAsset(_index,path,signal) { assert.equal(signal,controller.signal); calls.push(path); return Uint8Array.of(17+paths.indexOf(path)) },
    async identifyStockMap(_index,bytes,name) { assert.equal(name,'de_dust.bsp'); return bytes[0] === 17 ? manifest.maps.de_dust : null },
    ...overrides,
  }
  return {calls,modes,controller,source:createReplayStockSource(new LocalAssetSource(files),api,controller.signal,v=>modes.push(v))}
}
test('stock gate is lazy, recognizes only declared map and approved dependency paths', async () => {
  const { source, calls, modes } = session()
  assert.deepEqual(calls,[])
  assert.equal(await source.read(paths[2]),null)
  assert.deepEqual(calls,[])
  assert.equal((await source.read('maps/de_dust.bsp'))[0],17)
  assert.deepEqual(calls,['manifest',paths[0]])
  assert.equal((await source.read('maps/de_dust.wad'))[0],18)
  assert.equal((await source.read('wads/cstrike.wad'))[0],19)
  assert.equal((await source.read(paths[3]))[0],20)
  assert.equal((await source.read('env/duskyft.tga'))[0],21)
  assert.equal((await source.read(paths[5]))[0],22)
  assert.equal(await source.read('models/not-stock.mdl'),null)
  await assert.rejects(source.read('https://example.test/x.mdl'),/Invalid/)
  assert.deepEqual(calls,['manifest',...paths])
  assert.deepEqual(modes,['stock'])
})
test('same-name custom map and ambiguous orig BSP do not fetch asset bytes', async () => {
  const custom = session([file('de_dust.bsp',42)])
  assert.equal((await custom.source.read(paths[0]))[0],42)
  for(const key of paths.slice(1)) assert.equal(await custom.source.read(key),null)
  assert.deepEqual(custom.calls,['manifest'])
  const ambiguous = session([file('de_dust.bsp',42),file('de_dust.bsp',9)])
  assert.equal(await ambiguous.source.read(paths[0]),null)
  assert.deepEqual(ambiguous.calls,[])
})
test('verified local map and dependencies win and missing ones may use stock; cancellation honored', async () => {
  const local = session([file('de_dust.bsp',17),file('de_dust.wad',33),file('player.mdl',44)])
  assert.equal((await local.source.read(paths[0]))[0],17)
  assert.equal((await local.source.read(paths[1]))[0],33)
  assert.equal((await local.source.read(paths[3]))[0],44)
  assert.equal((await local.source.read(paths[5]))[0],22)
  assert.deepEqual(local.calls,['manifest',paths[5]])
  assert.deepEqual(local.modes,['mixed'])
  local.controller.abort()
  await assert.rejects(local.source.read(paths[3]),{name:'AbortError'})
})
test('failed or unverified stock download is not parsed as map', async () => {
  const offline = session([],{ loadStockManifest: async()=>{ throw Error('offline') } })
  assert.equal(await offline.source.read(paths[0]),null)
  const corrupt = session([],{ readStockAsset: async()=>Uint8Array.of(123) })
  assert.equal(await corrupt.source.read(paths[0]),null)
  assert.equal(await corrupt.source.read(paths[3]),null)
})
test('a different verified stock BSP renamed to the DEM map remains local-only', async () => {
  const local = session([file('de_dust.bsp',88)],{
    identifyStockMap:async()=>({bsp:'maps/de_dust2.bsp'}),
  })
  assert.equal((await local.source.read(paths[0]))[0],88)
  assert.equal(await local.source.read(paths[5]),null)
  assert.deepEqual(local.calls,['manifest'])
})
