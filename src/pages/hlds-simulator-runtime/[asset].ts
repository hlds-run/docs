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
const fixture = Buffer.from('WFhNQQADAQQzAgAAdAcAAHRHAAAYAAAAeJztkjFv00AUx19JBB5BYixSBqSCBG2REEJdCmpJi2RClKQVDCgY+2isJLY5nyEIBkY+Ah+CgRExw84HYGBkRYIV+F/9N7gGB1Vi5KSf3rt37/733rPNMZGPnx3nuDhiFkQWGyIGMbMl8h3rsojcAiPyCrwGp5H7BvYp7DvYLux7WAd8kHx9ov0KmuAb90eR2wQngANOgefgLFg9InIJ9iTYBi9BH8zAHYDyroxh12UQTpVuhzo1uet6Runc7Ss/jgJJJtleGA3DKDSSKv1Q6WGiw8huzNB46VhueEnHmyrY2cYkVJFJpbPjusP+oHe9s5X7u9c2Bjd70t0Xu5qZUay52VSpr8PEhHHEyL5Y7u70XHq7Sqc2pT2JPWP7n3EOy2DJzqZBC57w7BxnucS9tUHj4P5uZX/x137d2kXqLVCvdUi90T/We/Fz/6xW7zZYLc3m7ZzZVHO/HCL3TPPvuf/X72sTKGBoNZiCEES0Kc+t70v+XQfA49mYsS7vx+Ae9ey6IPl3Kr7BNnD5dp9n9l7GN+0a8U1LwnfWwAqx5xMQ8Ox8RcNq7rFmw/yMdS0zHlMroO9Ta4U19NhDwrdsv4/ZazGPaWluKc8eVd5tMecBa/Co1+LbirGA8WL2qqRZxFrMtfY+4zPmBozHrKfQ1uxZSr1kpflY3aEc/OaG+YM/9NlmrOi5yJU5d/r0fdYXsb66fJd9lv9LqZn7WmkW1Zrq8tM59dTdKf6Bak0/AAabtls=', 'base64');
const fixtureSHA256 = 'b4dd6c33ef21c115ff67a398b7e7a9c33657fbea4255cba3f47a8836e345e328';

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
