import { strict as assert } from 'node:assert'
import { readFileSync, statSync } from 'node:fs'

const [input] = process.argv.slice(2)
assert(process.argv.length === 3 && input?.endsWith('.bsp'), 'Pass the local compiled workshop-yard.bsp')
const size = statSync(input).size
assert(size >= 124 && size <= 32 * 1024 * 1024, 'Unexpected fixture BSP length')
const bsp = readFileSync(input)
assert.equal(bsp.length, size)
assert.equal(bsp.readInt32LE(0), 30, 'GoldSrc BSP version')
const lumps = Array.from({ length: 15 }, (_, i) => {
  const offset = bsp.readInt32LE(4 + i * 8)
  const length = bsp.readInt32LE(8 + i * 8)
  assert(offset >= 0 && length >= 0 && offset + length <= size && (!length || offset >= 124), `Invalid lump ${i}`)
  return bsp.subarray(offset, offset + length)
})
for (const [i, stride] of [[1, 20], [3, 12], [5, 24], [7, 20], [9, 8], [10, 28], [14, 64]]) {
  assert(lumps[i].length > 0 && lumps[i].length % stride === 0, `Missing geometry or invalid record size in lump ${i}`)
}
const entities = lumps[0].toString('ascii')
for (const classname of ['worldspawn', 'info_player_start', 'func_wall', 'light']) {
  assert.match(entities, new RegExp(`"classname"[ \\t]+"${classname}"`))
}
const visibility = lumps[4]
const leaves = lumps[10]
assert(visibility.length > 0, 'VIS did not produce visibility data')
let leavesWithPvs = 0
for (let i = 0; i < leaves.length; i += 28) {
  const offset = leaves.readInt32LE(i + 4)
  assert(offset >= -1 && offset < visibility.length, 'Invalid leaf PVS offset')
  if (offset >= 0) leavesWithPvs++
}
assert(leavesWithPvs > 0, 'No leaves with PVS data')
const faces = lumps[7]
const lighting = lumps[8]
assert(lighting.length > 0 && lighting.some(value => value > 0), 'RAD did not produce light samples')
let litFaces = 0
for (let i = 0; i < faces.length; i += 20) {
  const offset = faces.readInt32LE(i + 16)
  assert(offset >= -1 && (offset === -1 || offset + 3 <= lighting.length), 'Invalid face light offset')
  if (offset >= 0) litFaces++
}
assert(litFaces > 0, 'No faces with baked lighting')
console.log(JSON.stringify({ version: 30, bytes: size, vertices: lumps[3].length / 12,
  faces: faces.length / 20, visibilityBytes: visibility.length, leavesWithPvs,
  lightingBytes: lighting.length, litFaces }))
