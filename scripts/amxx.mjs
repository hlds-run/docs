import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const snapshot = new URL('../sdk/amxx/1.9.0.5303/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', snapshot)));
const selections = [
  ['plugins/include/amxmisc.inc', 19, 27],
  ['plugins/include/amxmodx.inc', 35, 44],
  ['plugins/include/amxmodx.inc', 391, 411],
];

export function parseSelection(text, path, start) {
  const lines = text.split('\n');
  const end = lines.findIndex(line => line.trim() === '*/');
  function reject(reason) {
    throw new Error(path + ':' + (start + Math.max(0, end + 1)) + ': ' + reason);
  }
  if (lines[0] !== '/**' || end < 1) reject('expected a documented declaration');
  const comment = lines.slice(1, end).map(line => line.replace(/^\s*\* ?/, '').trim());
  const declaration = lines.slice(end + 1).join('\n');
  const match = /^(native|forward|stock)\s+([A-Za-z_]\w*)\s*\(([^()]*)\)(\s*\{|;)$/.exec(declaration);
  if (!match || (match[1] === 'stock') !== match[4].endsWith('{')) reject('unsupported declaration or terminator');
  const [, kind, name, argumentsText] = match;
  const fields = new Map();
  let field = 'summary';
  for (const line of comment) {
    const tag = /^@(param\s+\S+|\w+)\s*(.*)$/.exec(line);
    if (tag) field = tag[1].replace(/\s+/, ' ');
    const value = tag ? tag[2] : line;
    if (value) fields.set(field, [fields.get(field), value].filter(Boolean).join(' '));
  }
  const params = argumentsText.trim() ? argumentsText.split(',').map(argument => {
    const parameter = /^(?:const\s+)?(?:[a-zA-Z_]\w*:)?([a-zA-Z_]\w*|\.\.\.)(?:\[\])?$/.exec(argument.trim());
    if (!parameter) reject('unsupported parameter: ' + argument.trim());
    return { name: parameter[1], description: fields.get('param ' + parameter[1]) ?? null };
  }) : [];
  return {
    schemaVersion: 1, sdk: manifest.sdk, version: manifest.version, kind, name,
    signature: declaration.replace(/\s*\{$/, ''), location: { path, line: start + end + 1 },
    documentation: fields.get('summary') ?? null, params,
    returns: fields.get('return') ?? null, deprecation: fields.get('deprecated') ?? null,
  };
}

export function extract() {
  return selections.map(([path, first, last]) => {
    const lines = readFileSync(new URL(path, snapshot), 'utf8').split(/\r?\n/);
    return parseSelection(lines.slice(first - 1, last).join('\n'), path, first);
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(extract(), null, 2));
}
