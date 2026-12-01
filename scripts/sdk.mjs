import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { globSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sdkRoot = join(root, 'sdk');
const segment = '[A-Za-z0-9_][A-Za-z0-9_.-]*';
const pathPattern = new RegExp(`^${segment}(?:/${segment})*$`);
const sourcePattern = /\.(inc|h|hh|hpp|hxx|c|cc|cpp|cxx)$/;
const releases = new Map();

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function discover() {
  const manifests = globSync('*/*/manifest.json', { cwd: sdkRoot }).sort();
  if (!manifests.length) throw new Error('No SDK manifests found in sdk/');
  for (const file of manifests) {
    const manifest = JSON.parse(readFileSync(join(sdkRoot, file), 'utf8'));
    const { sdk, version, title, language, parser, repository, revision, license, files, globs, storage = 'submodule' } = manifest;
    const key = `${sdk}/${version}`;
    const fail = reason => { throw new Error(`sdk/${file}: ${reason}`); };
    if (file !== key + '/manifest.json' || !/^[a-z][a-z0-9-]*$/.test(sdk) ||
        !/^[0-9][\w.-]*$/.test(version) || releases.has(key) ||
        typeof title !== 'string' || !title.trim() ||
        !['pawn', 'cpp'].includes(language) || typeof parser !== 'string' ||
        !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repository) ||
        !/^[a-f0-9]{40}$/.test(revision) || typeof license !== 'string' || !license.trim() ||
        !['submodule', 'vendored'].includes(storage)) fail('invalid SDK manifest');

    const directory = join(sdkRoot, key, storage === 'submodule' ? 'upstream' : 'vendored');
    if (storage === 'submodule') {
      let head;
      try {
        if (git(directory, 'rev-parse', '--show-prefix') !== '') throw new Error();
        head = git(directory, 'rev-parse', 'HEAD');
      } catch {
        fail('submodule is uninitialized. Run git submodule update --init --depth 1');
      }
      const pointer = git(root, 'ls-files', '--stage', '--', relative(root, directory)).split(/\s+/);
      if (head !== revision || pointer[0] !== '160000' || pointer[1] !== revision)
        fail(`expected submodule commit ${revision}, found HEAD ${head} and index ${pointer[1] ?? '(missing)'}`);
    } else if (typeof manifest.vendorReason !== 'string' || !manifest.vendorReason.trim()) {
      fail('vendored sources require vendorReason and SHA-256 checksums');
    }

    if ((!files && !globs) || (files && (!Array.isArray(files) || files.some(path => typeof path !== 'string' || !pathPattern.test(path)))) ||
        (globs && (!Array.isArray(globs) || globs.some(pattern => typeof pattern !== 'string' || !/^[\w.*/?-]+$/.test(pattern) ||
          pattern.startsWith('/') || pattern.split('/').includes('..'))))) fail('invalid files or globs');
    const matches = (globs ?? []).flatMap(pattern => {
      const paths = globSync(pattern, { cwd: directory });
      if (!paths.length) fail(`glob matched no sources: ${pattern}`);
      return paths;
    });
    const sources = [...new Set([...(files ?? []), ...matches])].sort();
    if (!sources.length || sources.some(path => !pathPattern.test(path) || !sourcePattern.test(path))) fail('invalid or empty source selection');
    const notices = manifest.notices ?? [];
    if (!Array.isArray(notices) || notices.some(path => typeof path !== 'string' || !pathPattern.test(path)))
      fail('invalid license notice paths');
    for (const path of [...sources, ...notices]) {
      const absolute = join(directory, path);
      if (!statSync(absolute, { throwIfNoEntry: false })?.isFile() || !realpathSync(absolute).startsWith(realpathSync(directory) + sep))
        fail(`missing or invalid source or notice: ${path}`);
      if (storage === 'vendored') {
        const hash = createHash('sha256').update(readFileSync(absolute)).digest('hex');
        if (manifest.checksums?.[path] !== hash) fail(`SHA-256 mismatch: ${path}`);
      }
    }
    if (storage === 'submodule') {
      const paths = [...sources, ...notices];
      const tracked = new Set(git(directory, 'ls-files', '-z', '--', ...paths).split('\0'));
      if (paths.some(path => !tracked.has(path)) || git(directory, 'diff', 'HEAD', '--name-only', '--', ...paths))
        fail('selected files differ from the pinned commit');
    }
    releases.set(key, { ...manifest, directory, sources, notices });
  }
}

export function sdkReleases() {
  if (!releases.size) discover();
  return [...releases.values()];
}

export function sourcePath(release, path) {
  return resolve(release.directory, path);
}

export function sourceImport(release, path) {
  return '/' + relative(root, sourcePath(release, path)).split(sep).join('/');
}
