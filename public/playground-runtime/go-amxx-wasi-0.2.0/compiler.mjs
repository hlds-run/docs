const encoder = new TextEncoder();
const wasmUrl = new URL('./amxxpc.wasm', import.meta.url);

async function instantiateWasi(wasi, fetchWasm) {
  const response = await fetchWasm(wasmUrl);
  if (!response.ok) throw new Error(`Cannot load the Go WASI compiler (HTTP ${response.status}).`);
  const imports = { wasi_snapshot_preview1: wasi.wasiImport };
  if (typeof WebAssembly.instantiateStreaming === 'function'
      && response.headers.get('content-type')?.split(';', 1)[0].trim() === 'application/wasm') {
    return (await WebAssembly.instantiateStreaming(response, imports)).instance;
  }
  return (await WebAssembly.instantiate(await response.arrayBuffer(), imports)).instance;
}

// The interface matches the Emscripten adapters so all compilers share one
// workspace validator, output validator, diagnostics parser and Worker timeout.
export default async function init({ print, printErr, fetchWasm = fetch } = {}) {
  const { WASI, File, Directory, PreopenDirectory, OpenFile, ConsoleStdout } = await import('./shim/index.js');
  const root = new PreopenDirectory('/', new Map());
  let cwd = '/';
  let started = false;

  function parts(path) {
    return (path.startsWith('/') ? path : cwd + '/' + path).split('/').filter(Boolean);
  }
  function lookup(segments) {
    let entry = root.dir;
    for (const segment of segments) {
      if (!(entry instanceof Directory)) return undefined;
      entry = entry.contents.get(segment);
    }
    return entry;
  }
  function add(path, entry) {
    const segments = parts(path), name = segments.pop();
    const directory = lookup(segments);
    if (!name || !(directory instanceof Directory) || directory.contents.has(name)) throw new Error('Invalid virtual compiler path.');
    directory.contents.set(name, entry);
  }
  function stream(write) {
    const decoder = new TextDecoder();
    const lineLimit = 2049; // Same limit plus one possible CR as compileJob.
    let pending = '';
    function consume(chunk) {
      let start = 0;
      for (let i = chunk.indexOf('\n'); i !== -1; i = chunk.indexOf('\n', start)) {
        const line = pending + chunk.slice(start, Math.min(i, start + lineLimit - pending.length));
        write?.(line.replace(/\r$/, ''));
        pending = '';
        start = i + 1;
      }
      pending += chunk.slice(start, start + lineLimit - pending.length);
    }
    return { descriptor: new ConsoleStdout(bytes => consume(decoder.decode(bytes, { stream: true }))),
      flush() {
        consume(decoder.decode());
        if (pending) write?.(pending.replace(/\r$/, ''));
        pending = '';
      } };
  }
  const stdout = stream(print);
  const stderr = stream(printErr);

  return {
    FS: {
      mkdir(path) { add(path, new Directory([])); },
      writeFile(path, contents) { add(path, new File(encoder.encode(contents))); },
      chdir(path) {
        if (!path.startsWith('/') || !(lookup(parts(path)) instanceof Directory)) throw new Error('Invalid virtual compiler working directory.');
        cwd = path;
      },
      readFile(path) {
        const file = lookup(parts(path));
        if (!(file instanceof File)) throw new Error('Compiler did not produce an AMXX file.');
        return file.data;
      },
    },
    async callMain(args) {
      if (started) throw new Error('This compiler instance already ran.');
      started = true;
      // This is a private in-memory tree populated by compileJob, not OPFS or
      // any browser/host directory. No environment or credentials are inherited.
      const wasi = new WASI(['/amxxpc', ...args], [`PWD=${cwd}`], [
        new OpenFile(new File([], { readonly: true })), stdout.descriptor, stderr.descriptor, root,
      ], { debug: false });
      try {
        return wasi.start(await instantiateWasi(wasi, fetchWasm));
      } finally {
        stdout.flush();
        stderr.flush();
      }
    },
  };
}
