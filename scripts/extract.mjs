import { readFileSync } from 'node:fs';
import { parseSource } from './pawn.mjs';
import { parseCpp } from './cpp.mjs';
import { parseHlsdk } from './hlsdk.mjs';
import { parseMetamod } from './metamod.mjs';
import { sourcePath } from './sdk.mjs';

const parsers = {
  pawn: (source, path, release) => parseSource(source, path, 1, {
    declarationOnly: release.sourcePublication === 'upstream-only' || release.referenceDeclarationsOnly === true,
  }),
  metamod: parseMetamod,
  cpp: parseCpp,
  hlsdk: parseHlsdk,
};

export function extractRelease(release, { report = console.warn } = {}) {
  const { sdk, version, parser, sources } = release;
  if (!Object.hasOwn(parsers, parser)) throw new Error(`${sdk}/${version}: unknown parser ${parser}`);
  return sources.flatMap(path => {
    const source = readFileSync(sourcePath(release, path), 'utf8');
    const parse = parsers[parser];
    const { records, diagnostics } = parse(source, path, release);
    diagnostics.forEach(message => report(`${sdk}/${version}/${message}`));
    const selection = parser === 'pawn' && release.publicSymbols?.[path];
    if (selection) for (const name of selection) {
      if (!records.some(record => record.name === name)) throw new Error(`${sdk}/${version}/${path}: unknown public symbol ${name}`);
    }
    return records.filter(record => !selection || selection.includes(record.name)).map(record => ({ schemaVersion: 1, sdk, version, ...record }));
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}
