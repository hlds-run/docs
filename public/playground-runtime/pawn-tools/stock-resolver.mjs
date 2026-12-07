import {
  STOCK_PAWN_TOOLS_CLOSURE, STOCK_PAWN_TOOLS_HOOK_CLOSURE, isStockHeader, isStockShadow, normalizeStockContext,
} from './stock-context.mjs';
export { STOCK_PAWN_TOOLS_SDK, STOCK_PAWN_TOOLS_CLOSURE, STOCK_PAWN_TOOLS_HOOK_CLOSURE, normalizeStockContext } from './stock-context.mjs';

const encoder = new TextEncoder();
const archiveURL = new URL('../amxx-1.10.0.5490/includes.json.gz', import.meta.url);

async function readCapped(stream, limit) {
  const reader = stream.getReader(), chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error('SDK include pack exceeds proof budget.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function loadStockPack(fetcher = fetch) {
  // The compiler registry fetches this same static archive. Browser input
  // cannot influence the URL, request method, headers or network body.
  const response = await fetcher(archiveURL, { credentials: 'omit', redirect: 'error' });
  if (!response.ok || !response.body) throw new Error('SDK proof asset unavailable.');
  let bytes = await readCapped(response.body, 2 * 1024 * 1024);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (bytes.byteLength > 384 * 1024) throw new Error('Compressed SDK archive exceeds proof budget.');
    bytes = await readCapped(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')), 2 * 1024 * 1024);
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

async function digest(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...hash].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function extractClosure(pack, entries) {
  if (pack === null || typeof pack !== 'object' || Array.isArray(pack) || Object.keys(pack).length > 128) return undefined;
  for (const key of Object.keys(pack)) {
    if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,80}$/.test(key) ||
      (isStockShadow(key) && !isStockHeader(key))) return undefined;
  }
  const includes = {};
  let total = 0;
  for (const name of entries) {
    const content = pack[name];
    if (!Object.hasOwn(pack, name) || typeof content !== 'string' ||
      /[\0\uD800-\uDFFF]/u.test(content) || content.length > 512 * 1024) return undefined;
    const byteLength = encoder.encode(content).byteLength;
    total += byteLength;
    if (byteLength > 512 * 1024 || total > 1024 * 1024) return undefined;
    includes[name] = content;
  }
  return includes;
}

export async function resolveStockEvidence(request, { fetcher = fetch } = {}) {
  const sdk = normalizeStockContext(request.sdkContext, request.files, request.action === 'lint');
  const primary = sdk && request.files.find(file => file.path === sdk.entry);
  // A cheap load gate, not security evidence or a Pawn lexer. The pinned Go
  // engines are authoritative about macros/directives and actual safe edits.
  if (!primary) return undefined;
  const coreRoot = /^[ \t]*#[ \t]*include[ \t]*<amxmodx(?:\.inc)?>/m.test(primary.source) ||
    request.action === 'lint' && /^[ \t]*#[ \t]*include(?:[ \t]*"amxmodx(?:\.inc)?"|[ \t]+amxmodx(?:\.inc)?)(?=[ \t\r\n]|$)/m.test(primary.source);
  const hookRoot = request.action === 'lint' &&
    /^[ \t]*#[ \t]*include(?:[ \t]*[<"]|[ \t]+)(?:fakemeta|hamsandwich)(?:\.inc)?(?=[>" \t\r\n]|$)/m.test(primary.source);
  if (!coreRoot && !hookRoot && !sdk.packageHeaders) return undefined;
  try {
    const includes = extractClosure(await loadStockPack(fetcher), (hookRoot || sdk.packageHeaders) ? STOCK_PAWN_TOOLS_HOOK_CLOSURE : STOCK_PAWN_TOOLS_CLOSURE);
    if (!includes) return undefined;
    // normalizeStockContext accepted only the stock browser compiler with
    // empty build-time defines and no additional prefix or compiler flags.
    if (request.action === 'lint') {
      // Use the same browser-cached bytes compilation receives. Only the
      // Go verifier can authenticate individual headers and their closure.
      for (const { name, source } of sdk.packageHeaders ?? []) includes[name] = source;
      return { sdk: sdk.compiler, entry: sdk.entry, includes, noExternalSymbols: true, noLocalShadows: true };
    }
    if (request.action !== 'format' || request.files.length !== 1) return undefined;
    const digests = Object.fromEntries(await Promise.all(
      Object.entries(includes).map(async ([name, text]) => [name, await digest(encoder.encode(text))]),
    ));
    return { sdk: sdk.compiler, entry: sdk.entry, workspacePaths: sdk.workspacePaths, digests };
  } catch { return undefined; } // unavailable/invalid asset or crypto => existing conservative engine
}
