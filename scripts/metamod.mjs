export function parseExport(signature, line, path = 'metamod/meta_api.h') {
  const match = /^C_DLLEXPORT (void|int) ([A-Za-z_]\w*)\(([^()]*)\);$/.exec(signature);
  const error = () => new Error(path + ':' + line + ': unsupported exported function declaration');
  if (!match) throw error();
  const params = match[3] === 'void' ? [] : match[3].split(',').map(parameter => {
    const item = /^(?:const\s+)?\w+\s+\**([a-zA-Z_]\w*)$/.exec(parameter.trim());
    if (!item) throw error();
    return { name: item[1], description: null };
  });
  return {
    kind: 'function',
    name: match[2], signature, location: { path, line }, documentation: null,
    params, returns: null, deprecation: null,
  };
}

export function parseMetamod(source, path, release) {
  const names = release.exports?.[path] ?? [];
  const records = [];
  for (const match of source.matchAll(/^C_DLLEXPORT\s+\w+\s+(\w+)\s*\([^;]*;/gm)) {
    if (!names.includes(match[1])) continue;
    const line = source.slice(0, match.index).split('\n').length;
    records.push(parseExport(match[0].replaceAll('\r\n', '\n'), line, path));
  }
  for (const name of names) {
    if (records.filter(record => record.name === name).length !== 1)
      throw new Error(`${path}:1: expected one supported export for ${name}`);
  }
  return { records, diagnostics: [] };
}
