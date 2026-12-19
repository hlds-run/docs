import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createStudioAudioDemo, encodeGoldSrcWav, GOLD_SRC_AUDIO_RATES, MAX_AUDIO_SECONDS,
  previewPcm, renderGoldSrcAudio, resampleMono, waveformPeaks,
} from '../src/lib/goldsrc-assets/studio-audio.mjs';

const near = (a, b, delta = 1e-5) => assert.ok(Math.abs(a - b) <= delta, `${a} != ${b}`);
const readAscii = (bytes, i) => String.fromCharCode(...bytes.slice(i, i + 4));

function wavChunks(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const number = (offset) => view.getUint32(offset, true);
  assert.equal(readAscii(bytes, 0), 'RIFF');
  assert.equal(number(4), bytes.length - 8);
  assert.equal(readAscii(bytes, 8), 'WAVE');
  const chunks = new Map();
  let end = 12;
  while (end <= bytes.length - 8) {
    const length = number(end + 4);
    chunks.set(readAscii(bytes, end), { offset: end + 8, length });
    end += 8 + length + (length & 1);
  }
  assert.equal(end, bytes.length);
  return { view, chunks };
}

test('22,050 Hz mono signed PCM has a canonical, little-endian RIFF/WAVE format', () => {
  const samples = Float32Array.of(-1, -0.5, 0, 0.5, 1);
  const wav = encodeGoldSrcWav({ samples, sampleRate: 22050, bitDepth: 16 });
  const { view, chunks } = wavChunks(wav);
  const fmt = chunks.get('fmt ');
  assert.equal(fmt.length, 16);
  assert.equal(view.getUint16(fmt.offset, true), 1);
  assert.equal(view.getUint16(fmt.offset + 2, true), 1);
  assert.equal(view.getUint32(fmt.offset + 4, true), 22050);
  assert.equal(view.getUint32(fmt.offset + 8, true), 44100); // bytes/s, not a 44.1 kHz profile
  assert.equal(view.getUint16(fmt.offset + 12, true), 2);
  assert.equal(view.getUint16(fmt.offset + 14, true), 16);
  assert.equal(chunks.has('cue '), false);
  const data = chunks.get('data');
  assert.equal(data.length, 10);
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => view.getInt16(data.offset + 2 * i, true)),
    [-32768, -16384, 0, 16384, 32767]);
});

test('8-bit PCM is unsigned, odd data is padded, and cue is the exact chosen sample', () => {
  const samples = Float32Array.of(-1, -0.5, 0, 0.5, 1);
  const wav = encodeGoldSrcWav({ samples, sampleRate: 11025, bitDepth: 8, loopStartSample: 3 });
  const { view, chunks } = wavChunks(wav);
  const data = chunks.get('data');
  const cue = chunks.get('cue ');
  assert.equal(cue.length, 28);
  assert.equal(view.getUint32(cue.offset, true), 1);
  assert.equal(view.getUint32(cue.offset + 4, true), 1);
  assert.equal(view.getUint32(cue.offset + 8, true), 3);
  assert.equal(readAscii(wav, cue.offset + 12), 'data');
  assert.equal(view.getUint32(cue.offset + 16, true), 0);
  assert.equal(view.getUint32(cue.offset + 20, true), 0);
  assert.equal(view.getUint32(cue.offset + 24, true), 3);
  assert.equal(data.length, 5);
  assert.deepEqual([...wav.slice(data.offset)], [0, 64, 128, 192, 255, 0]);
  assert.deepEqual([...previewPcm(samples, 8)], [-1, -0.5, 0, 0.5, 127 / 128]);
});

test('the 11,025 Hz profile preserves DC and filters energy above Nyquist', () => {
  const count = 22050;
  const rate = 22050;
  const tone = (hz) => Float32Array.from({ length: count }, (_, i) => Math.sin(2 * Math.PI * hz * i / rate));
  const rms = (series) => Math.sqrt(series.slice(80, -80).reduce((sum, x) => sum + x*x, 0) / (series.length - 160));
  const low = resampleMono(tone(1500), rate, 11025);
  const alias = resampleMono(tone(8000), rate, 11025);
  assert.equal(low.length, 11025);
  assert.ok(rms(low) > 0.68);
  assert.ok(rms(alias) < 0.01, 'decimator must suppress aliases');
  const flat = resampleMono(Float32Array.from({ length: 37 }, () => 0.37), rate, 11025);
  flat.forEach((value) => near(value, 0.37));
});

test('render trims in source frames, averages channels, applies fades and normalizes', () => {
  const channels = [Float32Array.of(0.8, 0.8, 0.8, 0.8, 0.8), Float32Array.of(0.4, 0.4, 0.4, 0.4, 0.4)];
  const rate = 22050;
  const source = { channels, sampleRate: rate };
  const clean = renderGoldSrcAudio(source, {
    trimStart: 1 / rate, trimEnd: 5 / rate, fadeIn: 1 / rate, fadeOut: 1 / rate,
    loopStart: 2 / rate,
  });
  assert.equal(clean.samples.length, 4);
  [0, 0.6, 0.6, 0].forEach((value, i) => near(clean.samples[i], value));
  assert.equal(clean.loopStartSample, 2);
  assert.equal(clean.clippedSamples, 0);
  assert.equal(channels[0][1], Math.fround(0.8), 'source data is not edited');
  const loud = renderGoldSrcAudio(source, { normalize: true, gainDb: 12 });
  assert.equal(loud.clippedSamples, 5);
  const normalized = renderGoldSrcAudio(source, { normalize: true });
  near(normalized.peak, 10 ** (-1 / 20));
});

test('waveform averages stereo first and leaves silent normalization finite', () => {
  const audio = { sampleRate: 22050, channels: [Float32Array.of(0.8, -0.6), Float32Array.of(-0.4, 0.2)] };
  const waveform = waveformPeaks(audio, 1);
  near(waveform[0], -0.2);
  near(waveform[1], 0.2);
  const empty = renderGoldSrcAudio({ sampleRate: 22050, channels: [new Float32Array(2)] }, { normalize: true });
  assert.deepEqual([...empty.samples], [0, 0]);
});

test('unsafe export settings and invalid ranges fail without writing a file', () => {
  const audio = createStudioAudioDemo();
  assert.throws(() => renderGoldSrcAudio(audio, { sampleRate: 44100 }), /supported GoldSrc/);
  assert.throws(() => renderGoldSrcAudio(audio, { bitDepth: 24 }), /supported GoldSrc/);
  assert.throws(() => renderGoldSrcAudio(audio, { trimStart: 1, trimEnd: 1 }), /trim range/);
  assert.throws(() => renderGoldSrcAudio(audio, { loopStart: 2.4 }), /Loop start/);
  assert.throws(() => renderGoldSrcAudio(audio, { fadeOut: Infinity }), /Fade out/);
  assert.throws(() => renderGoldSrcAudio(audio, { trimEnd: 0.2, fadeOut: 1 }), /Fade out/);
  assert.throws(() => encodeGoldSrcWav({ samples: Float32Array.of(0), bitDepth: 8, sampleRate: 11025, loopStartSample: 1 }), /Invalid loop/);
  assert.deepEqual(GOLD_SRC_AUDIO_RATES, [11025, 22050]);
  assert.equal(MAX_AUDIO_SECONDS, 600);
});
