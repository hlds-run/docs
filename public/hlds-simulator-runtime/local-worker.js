importScripts(new URL('wasm_exec.js', self.location).href);

async function bytes(name) {
  const response = await fetch(new URL(name, self.location), { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Could not load ' + name);
  return response.arrayBuffer();
}

const maxPluginBytes = 2 * 1024 * 1024;
let boot;
async function startEngine() {
  const wasm = await bytes('simulator.wasm');
  const go = new Go();
  const compiled = await WebAssembly.instantiate(wasm, go.importObject);
  void go.run(compiled.instance);
  if (typeof self.hldsSimRun !== 'function') throw new Error('Go WebAssembly entry point was not registered.');
}
// Each replay receives the user's local file explicitly. Nothing is sent to a server.
self.onmessage = async ({ data }) => {
  try {
    if (!(data?.plugin instanceof ArrayBuffer) || data.plugin.byteLength < 7 ||
        data.plugin.byteLength > maxPluginBytes) {
      throw new Error('Choose a compiled AMXX plugin between 7 bytes and 2 MiB.');
    }
    await (boot ??= startEngine());
    const file = new Uint8Array(data.plugin);
    const lifecycle = Object.hasOwn(data, 'actions');
    const run = lifecycle ? self.hldsSimRunLifecycle : self.hldsSimRun;
    if (typeof run !== 'function') {
      throw new Error('The saved simulator is out of date. Reconnect and update the offline pack.');
    }
    const input = lifecycle ? data.actions : data.steps;
    self.postMessage({ id: data.id, source: 'local', ...JSON.parse(run(file, JSON.stringify(input))) });
  } catch (error) {
    self.postMessage({ id: data?.id, source: 'local', error: String(error.message ?? error) });
  }
};
