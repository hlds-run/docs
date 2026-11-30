// Production build used by GitHub Pages. It keeps the normal `npm run build`
// path Chromium-free while making the PDF part of the same single Astro build.
import { spawnSync } from 'node:child_process';

const env = { ...process.env, PUBLIC_DOWNLOAD_BOOK: 'true' };
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(process.execPath, ['scripts/generate.mjs']);
run(npm, ['run', 'build:site']);
run(process.execPath, ['scripts/export-book.mjs']);
run(process.execPath, ['scripts/check-links.mjs']);
