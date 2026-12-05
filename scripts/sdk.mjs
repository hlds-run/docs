import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { globSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sdkRoot = join(root, 'sdk');
const segment = '[A-Za-z0-9_][A-Za-z0-9_.-]*';
const pathPattern = new RegExp(`^${segment}(?:/${segment})*$`);
const httpsUrl = /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[^\s<>()]*)?$/;
const githubRepository = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/;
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
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
      throw new Error(`sdk/${file}: expected a manifest object`);
    const { sdk, version, title, language, parser, repository, revision, license, files, globs, storage = 'submodule' } = manifest;
    const key = `${sdk}/${version}`;
    const fail = reason => { throw new Error(`sdk/${file}: ${reason}`); };
    if (file !== key + '/manifest.json' || !/^[a-z][a-z0-9-]*$/.test(sdk) ||
        !/^[0-9][\w.-]*$/.test(version) || releases.has(key) ||
        typeof title !== 'string' || !title.trim() ||
        !['pawn', 'cpp'].includes(language) || typeof parser !== 'string' ||
        typeof repository !== 'string' || !httpsUrl.test(repository) ||
        (storage === 'submodule' && !githubRepository.test(repository)) ||
        ((storage === 'submodule' || revision !== undefined) && !/^[a-f0-9]{40}$/.test(revision)) || typeof license !== 'string' || !license.trim() ||
        !['submodule', 'vendored'].includes(storage)) fail('invalid SDK manifest');
    if ((manifest.catalog !== undefined && typeof manifest.catalog !== 'boolean') ||
        (manifest.internalDefines !== undefined && (!Array.isArray(manifest.internalDefines) ||
          manifest.internalDefines.some(name => typeof name !== 'string' || !/^[A-Za-z_]\w*$/.test(name)))))
      fail('invalid catalog or internalDefines configuration');

    if (manifest.sourcePublication !== undefined &&
        (manifest.sourcePublication !== 'upstream-only' || parser !== 'pawn' || storage !== 'submodule' || manifest.notices?.length))
      fail('upstream-only publication requires a pinned Pawn submodule without locally published notices');
    if (manifest.referenceDeclarationsOnly !== undefined && (parser !== 'pawn' || typeof manifest.referenceDeclarationsOnly !== 'boolean'))
      fail('referenceDeclarationsOnly requires a Pawn parser and boolean value');
    if (manifest.referenceNotes !== undefined && (typeof manifest.referenceNotes !== 'string' || !/^[a-z][a-z0-9-]*$/.test(manifest.referenceNotes)))
      fail('invalid reference notes slug');

    const vendorDirectory = join(sdkRoot, key, 'vendored');
    const directory = storage === 'submodule' ? join(sdkRoot, key, 'upstream') : vendorDirectory;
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
    } else if (typeof manifest.vendorReason !== 'string' || !manifest.vendorReason.trim() ||
        typeof manifest.sourceArchive !== 'string' || !httpsUrl.test(manifest.sourceArchive)) {
      fail('vendored sources require vendorReason, sourceArchive and SHA-256 checksums');
    }

    if ((!files && !globs && !manifest.fallback) || (files && (!Array.isArray(files) || files.some(path => typeof path !== 'string' || !pathPattern.test(path)))) ||
        (globs && (!Array.isArray(globs) || globs.some(pattern => typeof pattern !== 'string' || !/^[\w.*/?\[\]{}(),!+@-]+$/.test(pattern) ||
          pattern.startsWith('/') || pattern.split('/').includes('..'))))) fail('invalid files or globs');
    const matches = (globs ?? []).flatMap(pattern => {
      const paths = globSync(pattern, { cwd: directory });
      if (!paths.length) fail(`glob matched no sources: ${pattern}`);
      return paths;
    });
    const upstreamSources = [...new Set([...(files ?? []), ...matches])];
    const fallback = manifest.fallback;
    if (fallback && (storage !== 'submodule' || typeof fallback.reason !== 'string' || !fallback.reason.trim() ||
        typeof fallback.asset !== 'string' || !fallback.asset.startsWith(repository + '/releases/download/') ||
        !fallback.checksums || !Object.keys(fallback.checksums).length)) fail('invalid release artifact fallback');
    const fallbackPaths = Object.keys(fallback?.checksums ?? {});
    if (fallbackPaths.some(path => upstreamSources.includes(path))) fail('fallback overlaps a selected upstream source');
    const sources = [...upstreamSources, ...fallbackPaths].sort();
    for (const selection of ['exports', 'alternatives', 'publicSymbols']) {
      const paths = manifest[selection];
      if (paths !== undefined && (!paths || typeof paths !== 'object' || Array.isArray(paths) ||
          Object.entries(paths).some(([path, names]) => !sources.includes(path) || !Array.isArray(names) ||
            names.some(name => typeof name !== 'string' || !/^[A-Za-z_]\w*$/.test(name)))))
        fail(`invalid ${selection} selection`);
    }
    if (!sources.length || sources.some(path => !pathPattern.test(path) || !sourcePattern.test(path))) fail('invalid or empty source selection');
    const notices = manifest.notices ?? [];
    if (!Array.isArray(notices) || notices.some(path => typeof path !== 'string' || !pathPattern.test(path)))
      fail('invalid license notice paths');
    // Inputs used for reference documentation need a pinned source location,
    // but must not be added to the catalog or public raw-source registry.
    const documentationSources = manifest.documentationSources ?? [];
    if (!Array.isArray(documentationSources) || documentationSources.some(path => typeof path !== 'string' || !pathPattern.test(path)))
      fail('invalid documentation source paths');
    const trackedInputs = [...new Set([...upstreamSources, ...notices, ...documentationSources])];
    const locations = new Map(trackedInputs.map(path => [path, { directory, asset: storage === 'vendored' ? manifest.sourceArchive : undefined }]));
    for (const path of fallbackPaths) locations.set(path, { directory: vendorDirectory, asset: fallback.asset });
    for (const [path, location] of locations) {
      const absolute = join(location.directory, path);
      if (!statSync(absolute, { throwIfNoEntry: false })?.isFile() || !realpathSync(absolute).startsWith(realpathSync(location.directory) + sep))
        fail(`missing or invalid source or notice: ${path}`);
      if (storage === 'vendored' || location.asset) {
        const hash = createHash('sha256').update(readFileSync(absolute)).digest('hex');
        if ((storage === 'vendored' ? manifest.checksums?.[path] : fallback.checksums[path]) !== hash) fail(`SHA-256 mismatch: ${path}`);
      }
    }
    if (storage === 'submodule') {
      const paths = trackedInputs;
      const tracked = new Set(git(directory, 'ls-files', '-z', '--', ...paths).split('\0'));
      if (paths.some(path => !tracked.has(path)) || (paths.length && git(directory, 'diff', 'HEAD', '--name-only', '--', ...paths)))
        fail('selected files differ from the pinned commit');
    }
    releases.set(key, { ...manifest, sources, notices, locations });
  }
}

export function sdkReleases() {
  if (!releases.size) discover();
  return [...releases.values()];
}

// Keep the viewer registry, its routes and the raw-source search on one policy.
export function publishedSourceReleases() {
  return sdkReleases().filter(release => release.sourcePublication !== 'upstream-only');
}

export function sourcePath(release, path) {
  const location = release.locations.get(path);
  if (!location) throw new Error(`${release.sdk}/${release.version}: unknown source or notice ${path}`);
  return resolve(location.directory, path);
}

export function sourceImport(release, path) {
  if (release.sourcePublication === 'upstream-only') throw new Error(`${release.sdk}/${release.version}: local source publication disabled`);
  return '/' + relative(root, sourcePath(release, path)).split(sep).join('/');
}

export function upstreamSource(release, path, range = '') {
  return release.locations.get(path)?.asset ?? `${release.repository}/blob/${release.revision}/${path}${range}`;
}
