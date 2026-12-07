import { PAWN_TOOLS_RUNTIME_DIR } from '../../public/playground-runtime/pawn-tools/manifest.mjs';
import { PawnToolError, normalizePawnTool } from '../../public/playground-runtime/pawn-tools/protocol.mjs';
export { PAWN_LINT_RULES, PAWN_TOOLCHAIN_REVISION } from '../../public/playground-runtime/pawn-tools/manifest.mjs';

const deadline = 15_000;
const cancellation = () => new DOMException('Pawn tools operation cancelled.', 'AbortError');

/** Format one buffer without touching workspace state or sending it over the network. */
export async function formatPawn(params, signal = params?.signal) {
  return invoke('format', params, signal);
}

/** Lint exactly the supplied buffers; positions are original UTF-8 bytes. */
export async function lintPawn(params, signal = params?.signal) {
  return invoke('lint', params, signal);
}

/** Preview safe deletions on one standalone buffer; the caller owns snapshot and compiler-settings checks. */
export async function previewPawnSafeFixes(params, signal = params?.signal) {
  return invoke('preview-safe-fixes', params, signal);
}

function invoke(action, params, signal) {
  if (signal?.aborted) throw cancellation();
  const normalized = normalizePawnTool(action, params);
  const rawBase = params.base ?? import.meta.env?.BASE_URL ?? '/';
  if (typeof rawBase !== 'string' || (rawBase !== '' && !/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*$/.test(rawBase))) {
    throw new PawnToolError('invalid-input', 'Pawn tools require a local site path.');
  }
  const base = rawBase.replace(/\/+$/, '');
  return new Promise((resolve, reject) => {
    let worker;
    let timer;
    let done = false;
    function finish(error, response) {
      if (done) return;
      done = true;
      worker?.terminate();
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(response);
    }
    const abort = () => finish(cancellation());
    const startup = () => finish(new PawnToolError('runtime-unavailable', 'Pawn tools could not start in this browser.'));
    try {
      worker = new Worker(`${base}/playground-runtime/${PAWN_TOOLS_RUNTIME_DIR}/worker.mjs`, { type: 'module' });
      signal?.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => finish(new PawnToolError('timeout', 'Pawn tools timed out. Try running on one file.')), deadline);
      worker.onmessage = ({ data }) => {
        if (data?.result) finish(null, data.result);
        else if (data?.error) finish(new PawnToolError(data.error.code, data.error.message));
        else finish(new PawnToolError('runtime-failed', 'Pawn tools returned an unreadable response.'));
      };
      worker.onerror = startup;
      worker.onmessageerror = startup;
      worker.postMessage({ action, params: action === 'format'
        ? { ...normalized.files[0], options: normalized.options, sdkContext: normalized.sdkContext }
        : { files: normalized.files, rules: normalized.rules, complexity: normalized.complexity, sdkContext: normalized.sdkContext } });
    } catch { startup(); }
  });
}
