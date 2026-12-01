import { parseCpp } from './cpp.mjs';

export function parseExport(signature, line, path) {
  const match = /^C_DLLEXPORT (void|int)\s+(?:WINAPI\s+)?([A-Za-z_]\w*)\s*\(([^()]*)\);$/.exec(signature);
  const error = () => new Error(path + ':' + line + ': unsupported exported function declaration');
  if (!match) throw error();
  const params = ['', 'void'].includes(match[3].trim()) ? [] : match[3].split(',').map(parameter => {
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
  const exports = [];
  const structuralSource = source.replace(/^C_DLLEXPORT\s+(?:void|int)\s+(?:WINAPI\s+)?\w+\s*\([^;]*;/gm,
    (signature, offset) => {
      const line = source.slice(0, offset).split('\n').length;
      exports.push(parseExport(signature.replaceAll('\r\n', '\n'), line, path));
      return signature.replace(/[^\r\n]/g, ' ');
    }).replace(/(?<=\()WINAPI(?=\s+\*)|(?<=\bvoid )MM_CDECL(?=\s+\w+\()/g,
      modifier => ' '.repeat(modifier.length));
  const { records, diagnostics } = parseCpp(source, path, { ...release, structuralSource });
  const publicNames = release.publicSymbols?.[path];
  const publicRecords = records.filter(record =>
    (!publicNames || publicNames.includes(record.name)) &&
    !(record.kind === 'function' && /^(?:mm_|mutil_)/.test(record.name)));

  return { records: [...exports, ...publicRecords], diagnostics };
}
