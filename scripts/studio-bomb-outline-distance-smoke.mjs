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
  const results = await page.evaluate(() => [1, 2, 3].flatMap(ratio => ['solid', 'dash', 'occluded'].flatMap(part =>
    (ratio===3?[[100,320,400]]:[[100,390,590],[100,740,390],[177,390,590],[280,390,590]]).map(shape =>
      ({ ratio, part, shape, ...window.measureBomb(...shape, ratio, part) })))))
  const rgba = x => sharp(Buffer.from(x.split(',')[1], 'base64')).raw().toBuffer({ resolveWithObject: true })
  const measure = ({ data, info }) => {
    let count = 0, peak = 0
    let peakColor = null
    const columns = new Set()
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] <= 8) continue
      count++
      if (data[i]>peak) { peak=data[i]; peakColor=[...data.subarray(i,i+3)] }
      if (i / (info.width * info.channels) < info.height / 2) columns.add((i / info.channels) % info.width)
    }
    return { count, peakColor, columns: [...columns].sort((a, b) => a - b) }
  }
  const widths = new Map()
  for (const { ratio, part, shape, before, after } of results) {
    const [x, y] = (await Promise.all([before, after].map(rgba))).map(measure)
    assert(x.count > 0)
    if (shape[0] > 220) assert.equal(after, before, `Far stroke changed at DPR ${ratio}, ${part}`)
    else {
      const boost = y.count / x.count
      widths.set([ratio,part,...shape].join(':'),boost)
      if (shape[0] === 100) {
        const [min,max] = ratio === 1 ? [2.8,4.4] : ratio === 2 ? [4.6,6.4] : [5,7.2]
        assert(boost >= min && boost <= max,
          `Expected a stronger bounded near boost at DPR ${ratio}, ${part}: ${boost.toFixed(2)}`)
      } else {
        const near = widths.get([ratio,part,100,390,590].join(':'))
        assert(boost > 1 && boost < near,`Expected a smooth intermediate boost: ${boost.toFixed(2)} < ${near.toFixed(2)}`)
      }
      assert.deepEqual(y.peakColor,x.peakColor,'Near lines retain the original orange and occluded opacity')
      if (part !== 'solid') {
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
  for (const [ratio,part] of [1,2].flatMap(r => ['solid','dash','occluded'].map(p => [r,p]))) {
    console.log(`DPR ${ratio} ${part}: ${[100,177].map(d=>widths.get([ratio,part,d,390,590].join(':')).toFixed(2)).join('× / ')}× near/midpoint`)
  }
  console.log(`DPR 3 capped: ${widths.get('3:solid:100:320:400').toFixed(2)}×`)
  assert.deepEqual(errors, [])
  console.log('PASS near solid/dashed strokes grow in portrait/landscape, far is pixel-identical and dash phase is preserved.')
} finally {
  await browser?.close()
  await server.close()
}
