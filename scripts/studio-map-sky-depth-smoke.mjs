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
  await page.waitForFunction(() => window.result?.outside, undefined, { timeout: 5000 }).catch(error => {
    throw new Error(errors.join('\n') || error.message)
  })
  const red = [255, 0, 0, 255]
  assert.deepEqual(await page.evaluate(() => window.result), {
    native: [red, [0, 255, 0, 255]],
    fallback: [red, [48, 75, 96, 255]],
    outside: [red, [0, 0, 0, 255]]
  })
  console.log('PASS opaque wall stays visible behind sky mask with native/fallback sky; adjacent unobstructed sky still renders.')
} finally {
  await browser?.close()
  await server.close()
}
