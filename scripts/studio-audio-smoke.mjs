import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioAudioDemo, renderGoldSrcAudio, encodeGoldSrcWav } from '../src/lib/goldsrc-assets/studio-audio.mjs';

const url = process.env.MODEL_VIEWER_URL;
assert(url, 'Specify MODEL_VIEWER_URL for the built Asset Studio.');
const executablePath = process.env.MODEL_VIEWER_CHROMIUM;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const fixture = { name: 'trim-smoke.wav', mimeType: 'audio/wav', buffer: Buffer.from(encodeGoldSrcWav(renderGoldSrcAudio(createStudioAudioDemo()))) };
const value = async locator => Number(await locator.getAttribute('aria-valuenow'));

async function drag(page, handle, shift, touch) {
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox();
  assert(box && box.width >= 20);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (touch) {
    const session = await page.context().newCDPSession(page);
    const send = (type, xArg) => session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: xArg, y }] });
    await send('touchStart', x);
    await send('touchMove', x + shift / 2);
    await send('touchMove', x + shift);
    await send('touchEnd', 0);
    await session.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + shift, y, { steps: 4 });
    await page.mouse.up();
  }
}

try {
  for (const [width, height, touch] of [[1440, 900, false], [768,1024,true], [390, 844, true], [320, 568, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    if (!touch) await page.addInitScript(() => {
      const original = AudioBuffer.prototype.copyToChannel;
      AudioBuffer.prototype.copyToChannel = function (samples, ...args) {
        window.previewSamples = Array.from(samples);
        return original.call(this, samples, ...args);
      };
    });
    await page.goto(url);
    await page.getByRole('tab', { name: /^Audio/ }).click();
    const audio = page.getByRole('region', { name: 'GoldSrc audio editor' });
    if (touch) {
      await audio.getByRole('button', { name: 'Try a test tone' }).click();
    } else {
      await audio.locator('input[type=file]').setInputFiles(fixture);
      await audio.getByText('trim-smoke.wav', { exact: true }).waitFor();
    }
    const start = audio.getByRole('slider', { name: 'Trim start', exact: true });
    const end = audio.getByRole('slider', { name: 'Trim end', exact: true });
    const seek = audio.getByRole('slider', { name: 'Playback position', exact: true });
    await start.waitFor();
    const duration = await value(end);
    const fadeIn = audio.getByRole('slider', { name: 'Fade in duration', exact: true });
    const fadeOut = audio.getByRole('slider', { name: 'Fade out duration', exact: true });
    const pause = audio.getByRole('button', { name: 'Pause preview' });
    const finished = audio.getByRole('status').filter({ hasText: 'Preview finished.' });
    const progress = (seconds) => page.waitForFunction(point => Number(document.querySelector('.audio-seek').getAttribute('aria-valuenow')) > point, seconds);

    const wave = await seek.boundingBox();
    assert(wave && wave.height >= 130, 'Waveform is the primary editing surface.');
    await drag(page, start, wave.width * .2, touch);
    assert(Math.abs(await value(start) / duration - .2) < .02, 'Drag the left trim grip on the waveform.');
    await drag(page, end, -wave.width * .2, touch);
    assert(Math.abs(await value(end) / duration - .8) < .02, 'Drag the right trim grip on the waveform.');
    await drag(page, fadeIn, wave.width * .15, touch);
    await drag(page, fadeOut, -wave.width * .12, touch);
    assert(Math.abs(await value(fadeIn) / duration - .15) < .02);
    assert(Math.abs(await value(fadeOut) / duration - .12) < .02);
    await drag(page, fadeIn, -wave.width * .16, touch);
    assert.equal(await value(fadeIn), 0, 'Dragging a fade back to its edge removes it.');
    await fadeIn.press('Shift+ArrowRight');
    assert.equal(await value(fadeIn), .1);

    await start.press('Shift+ArrowRight');
    assert(await value(start) > duration * .2 + .05);
    await seek.scrollIntoViewIfNeeded();
    const seekBox = await seek.boundingBox();
    const seekX = seekBox.x + seekBox.width * .58;
    const seekY = seekBox.y + seekBox.height * .6;
    if (touch) await page.touchscreen.tap(seekX, seekY);
    else await page.mouse.click(seekX, seekY);
    assert(Math.abs(await value(seek) / duration - .58) < .02, 'Click/tap the waveform to move the playhead.');
    await seek.press('Home');
    await seek.press('PageUp');
    assert(Math.abs(await value(seek) - Math.min(1, duration)) < .01);
    const play = audio.getByRole('button', { name: 'Play export preview' });
    assert.equal((await play.textContent()).trim(), '');
    assert.equal(await play.locator('svg').count(), 1);
    await play.click();
    await audio.getByRole('button', { name: 'Pause preview' }).click();
    await audio.getByRole('button', { name: /Stop preview/ }).click();
    assert.equal(await value(seek), await value(start));
    assert(await audio.evaluate(el => el.scrollWidth <= el.clientWidth + 2), 'No horizontal overflow in audio workspace.');
    const exportButton = audio.getByRole('button', { name: 'Download GoldSrc WAV' });
    const settings = audio.getByText('Audio & export settings', { exact: true });
    const rate = audio.getByLabel('Sample rate', { exact: true });
    assert(await exportButton.isVisible(), 'Export is a primary action outside the collapsed settings.');
    assert(!await rate.isVisible(), 'Advanced settings start collapsed.');
    if (width === 1440) {
      // Edit both edges without interrupting playback. An extension past the
      // previous end must play through; shrinking behind the cursor must stop.
      await play.click();
      await pause.waitFor();
      await drag(page, start, wave.width * .04, touch);
      await pause.waitFor();
      await progress(await value(start) + .16);
      await drag(page, end, -wave.width * .2, touch);
      await pause.waitFor();
      const shortEdge = await value(end);
      await drag(page, end, wave.width * .24, touch);
      await progress(shortEdge + .08);
      await pause.waitFor();
      await drag(page, end, -wave.width * .35, touch);
      await finished.waitFor();
      const newEdge = await value(end);
      assert(Math.abs(await value(seek) - newEdge) < .001);
      for (let replay = 0; replay < 2; replay++) {
        await play.click();
        await pause.waitFor();
        assert(await value(seek) < newEdge - .025, 'Replay starts at the selected left edge.');
        await finished.waitFor();
      }
      await settings.click();
      await audio.getByRole('combobox', { name: 'Sample rate' }).selectOption('11025');
      await audio.getByRole('combobox', { name: 'Bit depth' }).selectOption('8');
      await audio.getByRole('checkbox', { name: /Add a loop cue/ }).check();
      await play.click();
      await pause.waitFor();
      await page.waitForTimeout((await value(end) - await value(start)) * 1000 + 200);
      await pause.waitFor();
      await audio.getByRole('button', { name: /Stop preview/ }).click();
      const previewSamples = await page.evaluate(() => window.previewSamples);

      const waiting = page.waitForEvent('download');
      await exportButton.click();
      const file = await waiting;
      const bytes = await readFile(await file.path());
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bytes.readUInt16LE(22), 1);
      assert.equal(bytes.readUInt32LE(24), 11025);
      assert.equal(bytes.readUInt16LE(34), 8);
      assert(bytes.includes(Buffer.from('cue ')));
      const sourceFrames = Math.round(await value(end) * 22050) - Math.round(await value(start) * 22050);
      const expectedLength = Math.round(sourceFrames * 11025 / 22050);
      let data = 12;
      while (data + 8 < bytes.length && bytes.toString('ascii', data, data + 4) !== 'data') {
        const length = bytes.readUInt32LE(data + 4);
        data += 8 + length + (length % 2);
      }
      assert.equal(bytes.readUInt32LE(data + 4), expectedLength, 'Export respects dragged trim points sample-exactly.');
      const pcm = bytes.subarray(data + 8, data + 8 + expectedLength);
      assert.equal(pcm[0], 128, 'Fade in starts at digital silence.');
      assert.equal(pcm.at(-1), 128, 'Fade out ends at digital silence.');
      assert(pcm.some(sample => sample !== 128), 'The trimmed clip is not silent.');
      assert.deepEqual(previewSamples, Array.from(pcm, sample => (sample - 128) / 128), 'Preview uses the exact exported fade envelope and PCM samples.');
      await settings.click();
    }
    const savedEnd = await value(end);
    await drag(page, start, wave.width * .7, touch);
    assert(await value(start) < savedEnd && savedEnd - await value(start) < .001, 'Trim grips never cross.');
    await audio.getByRole('button', { name: 'Reset trim' }).click();
    assert.equal(await value(start), 0);
    assert.equal(await value(end), duration);
    assert.deepEqual(errors, []);
    if (process.env.STUDIO_AUDIO_SCREENSHOTS) await audio.screenshot({path: process.env.STUDIO_AUDIO_SCREENSHOTS + '/audio-' + width + '.png'});
    await page.close();
    console.log(width + '×' + height + ': ' + (touch ? 'Touch' : 'Mouse + 8-bit WAV export') + ' trim, keyboard, playback, no horizontal overflow');
  }
} finally {
  await browser.close();
}
