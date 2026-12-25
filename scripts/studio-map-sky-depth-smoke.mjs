import assert from 'node:assert/strict'
import { chromium } from 'playwright'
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
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${port}/scripts/studio-map-sky-depth.fixture.html`)
  await page.waitForFunction(() => window.result?.dof?.PerspectiveCamera, undefined, { timeout: 5000 }).catch(error => {
    throw new Error(errors.join('\n') || error.message)
  })
  const red = [255, 0, 0, 255]
  const { dof, ...sky } = await page.evaluate(() => window.result)
  assert.deepEqual(sky, {
    native: [red, [0, 255, 0, 255]],
    fallback: [red, [48, 75, 96, 255]],
    outside: [red, [0, 0, 0, 255]]
  })
  for (const [view, { clear, blurred, bothBlurred, backgroundDisabled }] of Object.entries(dof)) {
    assert.ok(clear.slice(32).some(pixel => pixel[1] === 255) &&
      clear.slice(32).some(pixel => pixel[2] === 255), view + ' clear sky has both stripe colors')
    assert.ok(blurred.slice(40,56).every(pixel => pixel[1] > 0 && pixel[2] > 0),
      view + ' sky at clear depth is blurred')
    assert.deepEqual(backgroundDisabled.slice(32), clear.slice(32), view + ' skips background blur when sky is not visible')
    for (const frame of [blurred, bothBlurred]) {
      assert.deepEqual(frame.slice(0,32), clear.slice(0,32), view + ' foreground does not acquire sky colors')
      assert.ok(frame.slice(32).every(pixel => pixel[0] === 0), view + ' sky does not acquire foreground colors')
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS perspective and orthographic depth of field blur the sky without crossing its foreground silhouette.')
  console.log('PASS opaque wall stays visible behind sky mask with native/fallback sky; adjacent unobstructed sky still renders.')
} finally {
  await browser?.close()
  await server.close()
}
