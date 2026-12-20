import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 } })
await server.listen()
let browser
try {
  const { port } = server.httpServer.address()
  browser = await chromium.launch({
    executablePath: process.env.MODEL_VIEWER_CHROMIUM || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 820, height: 840 } })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto(`http://127.0.0.1:${port}/scripts/studio-bomb-outline-distance.fixture.html`)
  await page.waitForFunction(() => window.measureBomb, {}, { timeout: 8_000 })
  const results = await page.evaluate(() => [1, 2].flatMap(ratio => ['solid', 'dash'].flatMap(part =>
    [[110, 390, 590], [110, 740, 390], [280, 390, 590]].map(shape =>
      ({ ratio, part, shape, ...window.measureBomb(...shape, ratio, part) })))))
  const rgba = x => sharp(Buffer.from(x.split(',')[1], 'base64')).raw().toBuffer({ resolveWithObject: true })
  const measure = ({ data, info }) => {
    let count = 0, peak = 0
    const columns = new Set()
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] <= 8) continue
      count++
      peak = Math.max(peak, data[i])
      if (i / (info.width * info.channels) < info.height / 2) columns.add((i / info.channels) % info.width)
    }
    return { count, peak, columns: [...columns].sort((a, b) => a - b) }
  }
  for (const { ratio, part, shape, before, after } of results) {
    const [x, y] = (await Promise.all([before, after].map(rgba))).map(measure)
    assert(x.count > 0)
    if (shape[0] > 220) assert.equal(after, before, `Far stroke changed at DPR ${ratio}, ${part}`)
    else {
      assert(y.count > x.count * 1.45 && y.count < x.count * 3.2,
        `Expected a modest near boost at DPR ${ratio}, ${part}: ${x.count}→${y.count}`)
      assert.equal(y.peak, x.peak, 'Near lines retain the original intensity and opacity')
      if (part === 'dash') {
        // Native line and quad rasterizers can disagree by one device pixel
        // right where a dash ends; the world-space phase and gaps remain.
        const oldCols = new Set(x.columns), newCols = new Set(y.columns)
        for (const [a, b] of [[oldCols, newCols], [newCols, oldCols]]) {
          assert([...a].every(col => b.has(col) || b.has(col - 1) || b.has(col + 1)),
            'Near dashed phase and gaps remain the same')
        }
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS near solid/dashed strokes grow in portrait/landscape, far is pixel-identical and dash phase is preserved.')
} finally {
  await browser?.close()
  await server.close()
}
