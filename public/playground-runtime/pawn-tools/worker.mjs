import { PAWN_TOOLS_WASM } from './manifest.mjs';
import { resolveStockEvidence } from './stock-resolver.mjs';
import { decodePawnTool, encodePawnTool, normalizePawnTool, PawnToolError, PAWN_TOOLS_OUTPUT_LIMIT } from './protocol.mjs';

async function run(request) {
  const stock = await resolveStockEvidence(request);
  // Raw compiler settings and unresolved workspace names are not passed to
  // Go; only the Worker can construct this capped evidence from real assets.
  const { sdkContext: _sdkContext, ...payload } = request;
  const bytes = encodePawnTool(stock ? { ...payload, stock } : payload);
  const { WASI, File, OpenFile, ConsoleStdout } = await import('../go-amxx-wasi-0.2.0/shim/index.js');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks = [];
  let size = 0;
  const capture = new ConsoleStdout(chunk => {
    size += chunk.length;
    if (size > PAWN_TOOLS_OUTPUT_LIMIT) throw new PawnToolError('output-limit', 'Pawn tools result exceeds the output limit.');
    chunks.push(decoder.decode(chunk, { stream: true }));
  });
  // Only transient stdin/stdout/stderr exist. No virtual or host directories,
  // OPFS, browser storage, user environment variables or network host calls.
  const wasi = new WASI(['/pawn-tools'], ['GOMEMLIMIT=96MiB'], [
    new OpenFile(new File(bytes, { readonly: true })), capture, new ConsoleStdout(() => {}),
  ], { debug: false });
  let response;
  try { response = await fetch(new URL(PAWN_TOOLS_WASM, import.meta.url), { credentials: 'omit' }); }
  catch { throw new PawnToolError('runtime-unavailable', 'Pawn tools could not load. Check your connection or offline pack.'); }
  if (!response.ok) throw new PawnToolError('runtime-unavailable', `Pawn tools could not load (HTTP ${response.status}).`);
  const imports = { wasi_snapshot_preview1: wasi.wasiImport };
  const instantiate = typeof WebAssembly.instantiateStreaming === 'function'
    && response.headers.get('content-type')?.split(';', 1)[0].trim() === 'application/wasm'
    ? WebAssembly.instantiateStreaming(response, imports)
    : response.arrayBuffer().then(buffer => WebAssembly.instantiate(buffer, imports));
  const { instance } = await instantiate;
  const exit = wasi.start(instance);
  chunks.push(decoder.decode());
  return decodePawnTool(request.action, chunks.join(''), exit, request);
}

self.onmessage = async ({ data }) => {
  // Jobs are deliberately single-use; the main thread always terminates this
  // worker on success, failed validation, timeout or cancellation.
  self.onmessage = null;
  try {
    const request = normalizePawnTool(data?.action, data?.params);
    self.postMessage({ result: await run(request) });
  } catch (error) {
    const known = error instanceof PawnToolError;
    self.postMessage({ error: {
      code: known ? error.code : 'runtime-failed',
      message: known ? error.message : 'Pawn tools could not run in this browser.',
    } });
  }
};
