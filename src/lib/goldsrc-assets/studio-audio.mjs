/** Local, deterministic processing for the GoldSrc Asset Studio audio pane. */
export const GOLD_SRC_AUDIO_RATES = Object.freeze([11025, 22050]);
export const GOLD_SRC_AUDIO_DEPTHS = Object.freeze([8, 16]);
export const MAX_AUDIO_SECONDS = 600;
export const MAX_AUDIO_INPUT_BYTES = 64 * 1024 * 1024;
const NORMALIZED_PEAK = 10 ** (-1 / 20);
const MAX_OUTPUT_FRAMES = MAX_AUDIO_SECONDS * GOLD_SRC_AUDIO_RATES.at(-1);
const SINC_PHASES = 192;
const sinc = (n) => Math.abs(n) < 1e-8 ? 1 : Math.sin(Math.PI * n) / (Math.PI * n);
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const asSample = (x) => Number.isFinite(x) ? x : 0;

function validateSource(audio) {
  const { channels, sampleRate } = audio ?? {};
  if (!Number.isInteger(sampleRate) || sampleRate < 1_000 || sampleRate > 384_000)
    throw Error('Unsupported source sample rate.');
  if (!Array.isArray(channels) || channels.length < 1 || channels.length > 8)
    throw Error('Input must have between one and eight decoded channels.');
  const frames = channels[0]?.length;
  if (!frames || channels.some((data) => !(data instanceof Float32Array) || data.length !== frames))
    throw Error('Decoded audio channels must have the same nonzero length.');
  if (frames > sampleRate * MAX_AUDIO_SECONDS)
    throw Error('Audio exceeds the 10-minute limit.');
  return { channels, sampleRate, frames, duration: frames / sampleRate };
}

function numberInRange(n, lo, hi, label) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < lo || n > hi)
    throw Error(label + ' must be between ' + lo + ' and ' + hi + '.');
  return n;
}

/**
 * Use a normalized, Blackman-windowed sinc before decimation: linear
 * interpolation alone would fold frequencies above the output Nyquist limit
 * into low-frequency cues. A small fixed phase table keeps this deterministic.
 */
export function resampleMono(samples, sourceRate, targetRate) {
  if (!(samples instanceof Float32Array) || !samples.length ||
      !Number.isInteger(sourceRate) || !Number.isInteger(targetRate) ||
      sourceRate < 1_000 || targetRate < 1_000 || sourceRate > 384_000 || targetRate > 384_000)
    throw Error('Invalid resampling input.');
  if (sourceRate === targetRate) return samples.slice();
  const length = Math.max(1, Math.round(samples.length * targetRate / sourceRate));
  if (length > MAX_OUTPUT_FRAMES) throw Error('Resampled audio is too long.');
  const result = new Float32Array(length);
  const cutoff = 0.94 * Math.min(1, targetRate / sourceRate);
  const radius = Math.min(128, Math.ceil(10 / cutoff));
  const taps = radius * 2;
  const table = new Float32Array(SINC_PHASES * taps);
  for (let phase = 0; phase < SINC_PHASES; phase++) {
    let sum = 0;
    const frac = phase / SINC_PHASES;
    const offset = phase * taps;
    for (let j = 0; j < taps; j++) {
      const x = j - radius + 1 - frac;
      const window = 0.42 + 0.5 * Math.cos(Math.PI * x / radius) + 0.08 * Math.cos(2 * Math.PI * x / radius);
      const weight = Math.abs(x) < radius ? cutoff * sinc(x * cutoff) * window : 0;
      sum += weight;
      table[offset + j] = weight;
    }
    for (let j = 0; j < taps; j++) table[offset + j] /= sum;
  }
  const stride = sourceRate / targetRate;
  const last = samples.length - 1;
  for (let i = 0; i < length; i++) {
    const position = i * stride;
    const center = Math.floor(position);
    const offset = Math.min(SINC_PHASES - 1, Math.floor((position - center) * SINC_PHASES)) * taps;
    const start = center - radius + 1;
    let value = 0;
    if (start >= 0 && start + taps - 1 <= last) {
      for (let j = 0; j < taps; j++) value += samples[start + j] * table[offset + j];
    } else {
      for (let j = 0; j < taps; j++) value += samples[clamp(start + j, 0, last)] * table[offset + j];
    }
    result[i] = value;
  }
  return result;
}

function downmix(channels, from, to) {
  const samples = new Float32Array(to - from);
  const gain = 1 / channels.length;
  for (const channel of channels) {
    for (let index = from; index < to; index++) samples[index - from] += asSample(channel[index]) * gain;
  }
  return samples;
}

/** Linear clip envelope, shared by playback, export and the waveform overlay. */
export function fadeEnvelopeGain(frame, frameCount, fadeInFrames, fadeOutFrames) {
  const rise = fadeInFrames ? Math.min(1, frame / fadeInFrames) : 1;
  const fall = fadeOutFrames ? Math.min(1, (frameCount - 1 - frame) / fadeOutFrames) : 1;
  return rise * fall;
}

/** Source times are absolute; the optional loop start is relative to the selected clip. */
export function renderGoldSrcAudio(audio, options = {}) {
  const input = validateSource(audio);
  const {
    trimStart = 0, trimEnd = input.duration, sampleRate = 22050, bitDepth = 16, gainDb = 0,
    fadeIn = 0, fadeOut = 0, normalize = false, loopStart = null,
  } = options;
  if (!GOLD_SRC_AUDIO_RATES.includes(sampleRate) || !GOLD_SRC_AUDIO_DEPTHS.includes(bitDepth))
    throw Error('Choose a supported GoldSrc PCM preset.');
  numberInRange(trimStart, 0, input.duration, 'Trim start');
  numberInRange(trimEnd, 0, input.duration, 'Trim end');
  numberInRange(gainDb, -60, 24, 'Gain (dB)');
  const from = Math.round(trimStart * input.sampleRate);
  const to = Math.round(trimEnd * input.sampleRate);
  if (from >= to) throw Error('Choose a trim range containing at least one source sample.');
  const selectedDuration = (to - from) / input.sampleRate;
  numberInRange(fadeIn, 0, selectedDuration + 1 / input.sampleRate, 'Fade in');
  numberInRange(fadeOut, 0, selectedDuration + 1 / input.sampleRate, 'Fade out');

  const source = downmix(input.channels, from, to);
  const samples = input.sampleRate === sampleRate ? source : resampleMono(source, input.sampleRate, sampleRate);
  const duration = samples.length / sampleRate;
  let loopStartSample = null;
  if (loopStart != null) {
    numberInRange(loopStart, 0, duration, 'Loop start');
    loopStartSample = Math.round(loopStart * sampleRate);
    if (loopStartSample >= samples.length) throw Error('Loop start must fall before the last sample boundary.');
  }
  const inFrames = Math.round(fadeIn * sampleRate);
  const outFrames = Math.round(fadeOut * sampleRate);
  let beforeGain = 0;
  for (let i = 0; i < samples.length; i++) {
    samples[i] *= fadeEnvelopeGain(i, samples.length, inFrames, outFrames);
    beforeGain = Math.max(beforeGain, Math.abs(samples[i]));
  }
  const makeup = normalize && beforeGain > 0 ? NORMALIZED_PEAK / beforeGain : 1;
  const gain = (10 ** (gainDb / 20)) * makeup;
  let clippedSamples = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i] * gain;
    if (Math.abs(value) > 1) clippedSamples++;
    samples[i] = clamp(value, -1, 1);
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  return { samples, sampleRate, bitDepth, duration, loopStartSample, clippedSamples, peak };
}

/** Return min/max pairs of the averaged channels for a source waveform. */
export function waveformPeaks(audio, columns = 1400) {
  const { channels, frames } = validateSource(audio);
  if (!Number.isInteger(columns) || columns < 1 || columns > 8192) throw Error('Invalid waveform width.');
  const buckets = Math.min(columns, frames);
  const peaks = new Float32Array(buckets * 2);
  for (let bucket = 0; bucket < buckets; bucket++) {
    const first = Math.floor(bucket * frames / buckets);
    const stop = Math.floor((bucket + 1) * frames / buckets);
    let min = Infinity;
    let max = -Infinity;
    for (let i = first; i < stop; i++) {
      let value = 0;
      for (let c = 0; c < channels.length; c++) value += asSample(channels[c][i]);
      value /= channels.length;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    peaks[bucket * 2] = clamp(min, -1, 1);
    peaks[bucket * 2 + 1] = clamp(max, -1, 1);
  }
  return peaks;
}

function quantize(sample, bitDepth) {
  const value = clamp(asSample(sample), -1, 1);
  return bitDepth === 8 ? clamp(Math.round(value * 128 + 128), 0, 255)
    : Math.round(value * (value < 0 ? 32768 : 32767));
}

/** Browser preview uses the same quantized content the actual export stores. */
export function previewPcm(samples, bitDepth) {
  if (!GOLD_SRC_AUDIO_DEPTHS.includes(bitDepth)) throw Error('Unsupported PCM depth.');
  return Float32Array.from(samples, (sample) => {
    const value = quantize(sample, bitDepth);
    return bitDepth === 8 ? (value - 128) / 128 : value / 32768;
  });
}

/** Encode canonical RIFF/WAVE PCM mono; optionally add a single tail-loop cue. */
export function encodeGoldSrcWav({ samples, sampleRate, bitDepth, loopStartSample = null } = {}) {
  if (!(samples instanceof Float32Array) || !samples.length || samples.length > MAX_OUTPUT_FRAMES)
    throw Error('Invalid PCM sample buffer.');
  if (!GOLD_SRC_AUDIO_RATES.includes(sampleRate) || !GOLD_SRC_AUDIO_DEPTHS.includes(bitDepth))
    throw Error('Unsupported GoldSrc WAV settings.');
  if (loopStartSample != null && (!Number.isInteger(loopStartSample) || loopStartSample < 0 || loopStartSample >= samples.length))
    throw Error('Invalid loop cue position.');

  const width = bitDepth / 8;
  const dataLength = samples.length * width;
  const cueLength = loopStartSample == null ? 0 : 36;
  const bytes = new Uint8Array(44 + cueLength + dataLength + (dataLength & 1));
  const view = new DataView(bytes.buffer);
  const tag = (offset, id) => {
    for (let i = 0; i < 4; i++) bytes[offset + i] = id.charCodeAt(i);
  };
  const u16 = (offset, value) => view.setUint16(offset, value, true);
  const u32 = (offset, value) => view.setUint32(offset, value, true);

  tag(0, 'RIFF'); u32(4, bytes.length - 8); tag(8, 'WAVE');
  tag(12, 'fmt '); u32(16, 16); u16(20, 1); u16(22, 1);
  u32(24, sampleRate); u32(28, sampleRate * width); u16(32, width); u16(34, bitDepth);

  let dataOffset = 36;
  if (cueLength) {
    tag(36, 'cue '); u32(40, 28); u32(44, 1);
    u32(48, 1); u32(52, loopStartSample); tag(56, 'data');
    u32(60, 0); u32(64, 0); u32(68, loopStartSample);
    dataOffset += cueLength;
  }
  tag(dataOffset, 'data'); u32(dataOffset + 4, dataLength);
  const first = dataOffset + 8;
  if (bitDepth === 8) {
    for (let i = 0; i < samples.length; i++) bytes[first + i] = quantize(samples[i], 8);
  } else {
    for (let i = 0; i < samples.length; i++) view.setInt16(first + i * 2, quantize(samples[i], 16), true);
  }
  return bytes;
}

/** Tiny original fixture audible without a local file or any network request. */
export function createStudioAudioDemo() {
  const sampleRate = 22050;
  const duration = 2.4;
  const frames = Math.round(sampleRate * duration);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const notes = [261.626, 329.628, 391.995, 523.251];
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const slot = Math.min(notes.length - 1, Math.floor(t * 2));
    const off = t - slot * 0.5;
    const envelope = Math.min(off / 0.02, 1) * Math.max(0, 1 - off / 0.48) ** 2;
    const phase = 2 * Math.PI * notes[slot] * off;
    left[i] = envelope * (0.38 * Math.sin(phase) + 0.08 * Math.sin(2 * phase));
    right[i] = envelope * (0.32 * Math.sin(phase) + 0.07 * Math.sin(3 * phase));
  }
  return { sampleRate, channels: [left, right] };
}
