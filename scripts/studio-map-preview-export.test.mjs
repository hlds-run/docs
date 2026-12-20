import assert from 'node:assert/strict'
import test from 'node:test'
import { mapAoResolution } from '../src/lib/goldsrc-assets/map-ambient-occlusion.ts'
import { captureRenderedMapPng, safeMapPngName } from '../src/lib/goldsrc-assets/map-preview-export.ts'

test('map PNG download names preserve normal and Unicode basenames without path or reserved characters', () => {
  assert.equal(safeMapPngName('C:\\Counter-Strike\\cstrike\\maps\\De_Train.BSP'), 'De_Train.png')
  assert.equal(safeMapPngName('/some/maps/\u0422\u0435\u0440\u043c\u0438\u043d\u0430\u043b.bsp'), '\u0422\u0435\u0440\u043c\u0438\u043d\u0430\u043b.png')
  assert.equal(safeMapPngName('../CON.bsp'), '_CON.png')
  assert.equal(safeMapPngName('.bsp'), 'goldsrc-map.png')
  assert.equal(safeMapPngName('dir/foo:bar?.bsp'), 'foo_bar_.png')
})
test('PNG render occurs before capture and a failed encoder rejects', async () => {
  const blob = new Blob(['fixture'], { type: 'image/png' })
  const order = []
  const canvas = { width: 20, height: 20, toBlob(callback, type) { order.push(type); callback(blob) } }
  assert.equal(await captureRenderedMapPng(canvas, () => order.push('render')), blob)
  assert.deepEqual(order, ['render', 'image/png'])
  await assert.rejects(captureRenderedMapPng({ ...canvas, toBlob(cb) { cb(null) } }, () => {}), /encode/)
})
test('AO working resolution does not exceed per-edge or total budget', () => {
  for (const [x, y] of [[3840, 2160], [768, 1024], [1440, 900], [320, 640], [8000, 400]]) {
    const [w, h] = mapAoResolution(x, y)
    assert.ok(w <= x && h <= y && w <= 1200 && h <= 768 && w * h <= 720000)
    assert.ok(Math.abs(w/h - x/y) < 0.1)
  }
})
