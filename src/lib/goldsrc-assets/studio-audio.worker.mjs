import { renderGoldSrcAudio, waveformPeaks } from './studio-audio.mjs';

let source = null;
self.addEventListener('message', ({ data }) => {
  const { id, op, audio, options } = data;
  try {
    if (op === 'peaks') {
      const peaks = waveformPeaks(audio);
      self.postMessage({ id, result: peaks }, [peaks.buffer]);
    } else if (op === 'source') {
      source = audio;
      self.postMessage({ id, result: true });
    } else if (op === 'render') {
      if (!source) throw Error('Open an audio file first.');
      const result = renderGoldSrcAudio(source, options);
      self.postMessage({ id, result }, [result.samples.buffer]);
    } else {
      throw Error('Unknown audio operation.');
    }
  } catch (reason) {
    self.postMessage({ id, error: reason?.message ?? String(reason) });
  }
});
