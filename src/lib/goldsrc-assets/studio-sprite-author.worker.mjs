import { encodeStudioSprite } from './studio-sprite-author.mjs';

self.addEventListener('message', ({ data }) => {
  try {
    const result = encodeStudioSprite(data.frames, data.options);
    self.postMessage({ result }, [result.bytes.buffer]);
  } catch (reason) {
    self.postMessage({ error: reason?.message ?? String(reason) });
  }
});
