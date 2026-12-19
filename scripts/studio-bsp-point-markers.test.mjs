import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createBspPointMarkerLayer, createLocalPointSpriteResolver, safePointSpritePath } from '../src/lib/goldsrc-assets/bsp-point-markers.ts'
import { createStudioSpriteDemo, parseStudioSprite } from '../src/lib/goldsrc-assets/studio-sprite.mjs'

const demo = createStudioSpriteDemo()
const light = { classname: 'light', origin: [4, 8, 24], sprite: 'sprites/light.spr' }
const named = (name, relative = '') => Object.defineProperty(new File([demo], name), 'webkitRelativePath', { value: relative })

test('marker hints are local, bounded and do not resolve ambiguous sprites', () => {
  for (const bad of ['https://elsewhere.test/light.spr', '/sprites/light.spr', 'C:\\sprites\\light.spr', '../light.spr',
    'sprites/../light.spr', 'sprites/%2e%2e/light.spr', 'sprites/light.spr?x', 'sprites/light.spr\x00']) assert.equal(safePointSpritePath(bad), null)
  assert.equal(safePointSpritePath('Sprites\\Tools\\LIGHT.SPR'), 'sprites/tools/light.spr')
  const a = named('light.spr', 'Half-Life/valve/sprites/tools/light.spr')
  const b = named('light.spr', 'Half-Life/cstrike/sprites/ambient/light.spr')
  assert.equal(createLocalPointSpriteResolver([a, b])('sprites/tools/light.spr'), a)
  assert.equal(createLocalPointSpriteResolver([a, b])('sprites/ambient/light.spr'), b)
  assert.equal(createLocalPointSpriteResolver([a, b])('sprites/other/light.spr'), null)
  const loose = named('light.spr')
  assert.equal(createLocalPointSpriteResolver([loose])('sprites/tools/light.spr'), loose)
  assert.equal(createLocalPointSpriteResolver([loose, named('light.spr')])('sprites/tools/light.spr'), null)
})

test('fallback glyph appears without local sprite; valid file replaces it and is released on reset', async () => {
  let changes = 0
  const layer = createBspPointMarkerLayer(() => changes++)
  await layer.setRows([light, { classname: 'light', origin: [NaN, 0, 0] }], [])
  assert.equal(layer.group.children.length, 1)
  const marker = layer.group.children[0]
  assert.deepEqual(marker.position.toArray(), [4, 24, -8])
  const fallback = marker.material
  assert.equal(fallback.map.image.width, 24)
  assert.equal(fallback.depthTest, true)
  assert.equal(fallback.depthWrite, false)
  const sprite = named('light.spr')
  await layer.setRows([light, light], [sprite])
  const [a, b] = layer.group.children
  assert.equal(a.material, b.material)
  assert.notEqual(a.material, fallback)
  const frame = parseStudioSprite(demo).slots[0].frames[0]
  assert.equal(a.material.map.image.width, frame.width)
  assert.equal(a.material.map.image.height, frame.height)
  layer.update(new THREE.PerspectiveCamera(63, 1, 0.1, 1000), 720)
  assert.equal(a.scale.x / a.scale.y, frame.width / frame.height)
  let disposed = false
  a.material.map.addEventListener('dispose', () => disposed = true)
  await layer.setRows([])
  assert.equal(layer.group.children.length, 0)
  assert.equal(disposed, true)
  assert.ok(changes >= 4)
  layer.dispose()
})

test('stale sprite loads never publish, and row budget truncates large inputs', async () => {
  const layer = createBspPointMarkerLayer(() => {})
  const sprite = named('light.spr')
  let resolve
  Object.defineProperty(sprite, 'arrayBuffer', { value: () => new Promise(done => resolve = done) })
  const pending = layer.setRows([light], [sprite])
  assert.equal(layer.group.children[0].material.map.image.width, 24)
  await layer.setRows([])
  resolve(demo.buffer.slice(demo.byteOffset, demo.byteOffset + demo.byteLength))
  await pending
  assert.equal(layer.group.children.length, 0)
  await layer.setRows(Array.from({ length: 312 }, () => light))
  assert.equal(layer.group.children.length, 192)
  layer.dispose()
  assert.equal(layer.group.children.length, 0)
})
