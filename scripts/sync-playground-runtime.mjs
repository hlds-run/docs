import { access, cp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const vendor = new URL('../vendor/pawn-playground/', import.meta.url);
const source = new URL('public/playground-runtime/', vendor);
const output = new URL('../public/playground-runtime/', import.meta.url);
const stamp = new URL('../.playground-runtime-revision', import.meta.url);
try { await access(new URL('registry.mjs', source)); }
catch { throw Error('Run git submodule update --init vendor/pawn-playground to fetch the pinned Playground.'); }
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: vendor, encoding: 'utf8' }).trim();
const previous = await readFile(stamp, 'utf8').catch(() => '');
if (previous !== revision) await rm(output, { recursive: true, force: true });
await cp(source, output, { recursive: true });
await writeFile(stamp, revision);
