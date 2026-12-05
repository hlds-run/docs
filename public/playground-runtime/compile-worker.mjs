import { compileJob } from './compile-job.mjs';

// A worker gets exactly one build. The UI can terminate a blocked compiler.
self.onmessage = async ({ data }) => {
  self.onmessage = null;
  const result = await compileJob(data);
  self.postMessage(result, result.artifact ? [result.artifact] : []);
  self.close();
};
