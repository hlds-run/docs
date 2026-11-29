import { readFileSync } from 'node:fs';
const root = new URL('../sdk/metamod/1.21.1-am/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root)));
const path = 'metamod/meta_api.h';

export function parseExport(signature, line) {
  const match = /^C_DLLEXPORT (void|int) ([A-Za-z_]\w*)\(([^()]*)\);$/.exec(signature);
  const error = () => new Error(path + ':' + line + ': unsupported exported function declaration');
  if (!match) throw error();
  const params = match[3] === 'void' ? [] : match[3].split(',').map(parameter => {
    const item = /^(?:const\s+)?\w+\s+\**([a-zA-Z_]\w*)$/.exec(parameter.trim());
    if (!item) throw error();
    return { name: item[1], description: null };
  });
  return {
    schemaVersion: 1, sdk: manifest.sdk, version: manifest.version, kind: 'function',
    name: match[2], signature, location: { path, line }, documentation: null,
    params, returns: null, deprecation: null,
  };
}

export function extractMetamod() {
  const lines = readFileSync(new URL(path, root), 'utf8').split(/\r?\n/);
  return [[129,129], [134,136]].map(([first,last]) => parseExport(lines.slice(first-1,last).join('\n'), first));
}
