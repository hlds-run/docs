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
  await page.waitForFunction(() => window.result?.bokeh?.heart, undefined, { timeout: 5000 }).catch(error => {
    throw new Error(errors.join('\n') || error.message)
  })
  const red = [255, 0, 0, 255]
  const { dof, colors, bokeh, ...sky } = await page.evaluate(() => window.result)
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
    assert.deepEqual(blurred.slice(0,32), clear.slice(0,32), view + ' focused geometry stays sharp')
    assert.ok(blurred.slice(32).every(pixel => pixel[0] === 0), view + ' focused geometry does not bleed into sky')
    // At a near focus distance, both the distant wall and sky are defocused.
    // Their edge must become a gradual transition in both directions.
    const transition = bothBlurred.slice(20,44).map(pixel => pixel[0])
    assert.ok(transition.filter(value => value > 0 && value < 255).length >= 6,
      view + ' distant silhouette has a multi-pixel blur transition')
    assert.ok(bothBlurred[31][0] < 255 && bothBlurred[32][0] > 0,
      view + ' blur crosses both sides of the distant sky boundary')
    assert.ok(transition.every((value, index) => !index || value <= transition[index - 1] + 1),
      view + ' edge transition is monotonic rather than a hard contour or a halo')
    assert.deepEqual(bothBlurred.slice(0,20), clear.slice(0,20), view + ' distant wall interior retains its color')
    assert.ok(bothBlurred.slice(44).every(pixel => pixel[0] === 0), view + ' edge blur does not extend outside its radius')
  }
  for (const [view, { direct, focused, defocused }] of Object.entries(colors)) {
    assert.ok(direct.every(pixel => pixel.slice(0,3).every(value => value > 20 && value < 245)), view + ' real midtones')
    for (const [name, frame] of Object.entries({ focused, defocused })) {
      assert.ok(frame.every((pixel, index) => pixel.every((value, channel) =>
        Math.abs(value - direct[index][channel]) <= 1)),
        view + ' ' + name + ' preserves display colors: ' + JSON.stringify({ direct, frame }))
    }
  }
  assert.equal(Object.keys(bokeh).length,6)
  for(const [shape,{focused,blurred}] of Object.entries(bokeh)){
    assert.deepEqual(focused,bokeh.round.focused,shape+' leaves in-focus light identical')
    assert.notDeepEqual(blurred,focused,shape+' expands the defocused highlight')
    assert.ok(blurred.filter(n=>n>0).length>100,shape+' produces a multi-pixel blur')
  }
  for(const shape of Object.keys(bokeh).filter(s=>s!=='round')){
    assert.notDeepEqual(bokeh[shape].blurred,bokeh.round.blurred,shape+' changes the aperture kernel')
  }
  // Projected heart has a notch above its center and a tapered lower tip.
  // Readback rows are bottom-up (WebGL coordinates).
  const lit=(shape,x,y)=>bokeh[shape].blurred[y*64+x]>0
  assert.ok(lit('heart',24,39)&&lit('heart',39,39),'Heart retains both upper lobes')
  assert.ok(!lit('heart',18,20)&&!lit('heart',45,20),'Heart tapers below')
  assert.ok(!lit('square',32,49)&&lit('star',32,45),'Star has an upward point unlike the square')
  assert.deepEqual(errors, [])
  console.log('PASS BSP and standard material midtones retain gamma-correct brightness with depth of field.')
  console.log('PASS perspective and orthographic depth of field blur distant sky silhouettes while preserving focused geometry.')
  console.log('PASS opaque wall stays visible behind sky mask with native/fallback sky; adjacent unobstructed sky still renders.')
} finally {
  await browser?.close()
  await server.close()
}
