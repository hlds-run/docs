import type { APIRoute } from 'astro';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const prerender = true;

const contentTypes = {
  'worker.js': 'application/javascript',
  'wasm_exec.js': 'application/javascript',
  'simulator.wasm': 'application/wasm',
  'timers.amxx': 'application/octet-stream',
  'LICENSE-Go.txt': 'text/plain; charset=utf-8',
} as const;

// Original timers.sma compiled with AMXX 1.10.0.5490 -d0. Its source is shown
// on the demo page; ship the fixture rather than another browser compiler.
const fixture = Buffer.from('WFhNQQADAQS9AQAAEAYAABBGAAAYAAAAeJztlL9r20AUx5/cELQUNHhIIEO2LiE0W8niQBI3BdUJkVKaSSi2ao5IspEuxZClY8eOIXO7dcjQsX9A/4SMGdK10KVr+z30tbk4lamhYx58+N679+PenUDeosjNT9f1xJVVR8R9JOJhz2uL/IY9E5HXYEg+gAvQQ+4l9Cv0k9mHXkFdsyeVfaNeU7+DBfCD/i/jo84x54LHAMdvLUNbEqosKdqqKHW19GOdFNUySLqDvCfD9Kyv8kjlSkuR9FWJhKjalDIp3hqvULmGoyMdl6fyMh524iyBjrZTleS6lM6R70dBePii87xav9rdDvcPpZ0OYi0y4qzr4Am4cir9TH1PHVGbYwXnrF0DS6z/wvgC4w7jLuNCbTbu+t6Uf+tM/JbRFfZrsN/qnP2WGv+3397Ef1fb7xg8td5WN+rfZjr34xy51/+Q+2D3bQckQFMLkAEFcmrJuFl3pfquIYgZO+XeAesH4IT9jG1I9Z3G32AP+Dw7YMzUnfFM28z/KGWsb80VTc2omR/Sz6z7tLlXWHex7W81Addd3sec05uR7/M97HcU693s3E3wpmamuvxyxjx1NWnNTH8A3VaEwQ==', 'base64');
const fixtureSHA256 = '271e9b583cbd1af64778b6ed719fb0535393baba90cca0a769c25709e4ea31f3';

const worker = `
importScripts(new URL('wasm_exec.js', self.location).href);

async function bytes(name) {
  const response = await fetch(new URL(name, self.location), { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Could not load ' + name);
  return response.arrayBuffer();
}

const boot = Promise.all([bytes('simulator.wasm'), bytes('timers.amxx')]).then(async ([wasm, fixture]) => {
  const go = new Go();
  const compiled = await WebAssembly.instantiate(wasm, go.importObject);
  void go.run(compiled.instance);
  return new Uint8Array(fixture);
});

self.onmessage = async ({ data }) => {
  try {
    const file = await boot;
    self.postMessage({ id: data.id, ...JSON.parse(self.hldsSimRun(file, JSON.stringify(data.steps))) });
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error.message ?? error) });
  }
};
`;

const goEnv = {
  ...process.env,
  GOENV: 'off',
  GOTOOLCHAIN: 'local',
  GOWORK: 'off',
};
const unavailable = 'The simulator was not built here. Install Go 1.24 or newer and rebuild the docs.';
const noGoWorker = `self.onmessage = ({ data }) => self.postMessage({ id: data.id, error: ${JSON.stringify(unavailable)} });`;

let resolvedGoRoot: string | null | undefined;

function findGo(): string | null {
  if (resolvedGoRoot !== undefined) return resolvedGoRoot;
  try {
    const options = {
      env: goEnv, encoding: 'utf8' as const, stdio: 'pipe' as const,
      timeout: 2500, killSignal: 'SIGKILL' as const,
    };
    const installed = execFileSync('go', ['version'], options);
    const version = /^go version go(\d+)\.(\d+)\b/.exec(installed);
    if (!version || Number(version[1]) < 1 || (Number(version[1]) === 1 && Number(version[2]) < 24)) {
      throw new Error('Unsupported Go version.');
    }
    resolvedGoRoot = execFileSync('go', ['env', 'GOROOT'], options).trim();
    if (!resolvedGoRoot) throw new Error('Go did not report GOROOT.');
    return resolvedGoRoot;
  } catch (cause) {
    if (process.env.GITHUB_ACTIONS === 'true') {
      throw new Error('GitHub Actions requires Go 1.24 or newer on PATH to publish the HLDS Simulator demo.', { cause });
    }
    resolvedGoRoot = null;
    return null;
  }
}

export function getStaticPaths() {
  const goRoot = findGo();
  const assets = goRoot ? Object.keys(contentTypes) : ['worker.js', 'LICENSE-Go.txt'];
  return assets.map((asset) => ({ params: { asset }, props: { goRoot } }));
}

function buildWasm() {
  const work = mkdtempSync(join(tmpdir(), 'docs-hlds-sim-'));
  const output = join(work, 'simulator.wasm');
  try {
    execFileSync('go', [
      'build', '-buildvcs=false', '-trimpath', '-ldflags=-s -w', '-o', output,
      'examples/hlds-simulator/runtime.go',
    ], {
      env: { ...goEnv, GOOS: 'js', GOARCH: 'wasm', CGO_ENABLED: '0' },
      stdio: 'pipe',
      timeout: 180_000,
      killSignal: 'SIGKILL',
    });
    return readFileSync(output);
  } catch (cause) {
    throw new Error('Could not build the HLDS Simulator demo. Go 1.24 or newer is required.', { cause });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export const GET: APIRoute = ({ params, props }) => {
  const asset = params.asset;
  const goRoot: string | null = props.goRoot;
  let body: string | Buffer;
  switch (asset) {
    case 'worker.js':
      body = goRoot ? worker : noGoWorker;
      break;
    case 'wasm_exec.js':
      if (!goRoot) return new Response(unavailable, { status: 503 });
      body = readFileSync(join(goRoot, 'lib', 'wasm', 'wasm_exec.js'));
      break;
    case 'simulator.wasm':
      body = buildWasm();
      break;
    case 'timers.amxx':
      if (createHash('sha256').update(fixture).digest('hex') !== fixtureSHA256) {
        throw new Error('HLDS Simulator Pawn fixture checksum does not match.');
      }
      body = fixture;
      break;
    case 'LICENSE-Go.txt':
      body = goRoot ? readFileSync(join(goRoot, 'LICENSE')) : unavailable + '\n';
      break;
    default:
      return new Response(null, { status: 404 });
  }
  return new Response(typeof body === 'string' ? body : Uint8Array.from(body), {
    headers: { 'Content-Type': contentTypes[asset] },
  });
};
