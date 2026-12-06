import { access, readFile } from 'node:fs/promises';
import { COMPILERS } from '../public/playground-runtime/registry.mjs';

export const goWasiId = 'go-amxx-wasi-0.2.0';
const runtime = new URL('../public/playground-runtime/', import.meta.url);
const built = await access(new URL(goWasiId + '/amxxpc.wasm', runtime)).then(() => true, () => false);
if (!built && process.env.PLAYGROUND_GO_WASI_REQUIRED === '1') throw Error('Run scripts/build-playground-go-wasi.sh before testing.');
export const testCompilers = COMPILERS.filter(compiler => built || compiler.id !== goWasiId);

export async function loadCompiler(compiler) {
  const { default: init } = await import(new URL(compiler.id + '/compiler.mjs', runtime));
  if (compiler.id !== goWasiId) return init;
  return options => init({ ...options, fetchWasm: async url =>
    new Response(await readFile(url), { headers: { 'Content-Type': 'application/wasm' } }) });
}
