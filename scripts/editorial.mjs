import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

export function readMetadata(text, ids) {
  const metadata = parse(text);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata))
    throw new Error('Expected a symbol mapping in metadata/symbols.yml');
  for (const [id, fields] of Object.entries(metadata)) {
    if (!ids.has(id)) throw new Error('Unknown editorial ID: ' + id);
    if (!fields || typeof fields !== 'object' || Array.isArray(fields))
      throw new Error('Expected editorial fields for ' + id);
    for (const [key, value] of Object.entries(fields)) {
      if (!['description', 'example'].includes(key) || typeof value !== 'string' || !value.trim())
        throw new Error('Invalid editorial field ' + key + ' for ' + id);
    }
    const filename = id.startsWith('reference/metamod/') ? /^[\w-]+\.cpp$/ : /^[\w-]+\.sma$/;
    if (fields.example && !filename.test(fields.example))
      throw new Error('Expected an SDK sample filename for ' + id);
  }
  return metadata;
}

export function exampleText(filename) {
  return readFileSync(new URL('../examples/' + filename, import.meta.url), 'utf8').trimEnd();
}
