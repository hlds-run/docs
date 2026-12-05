import { readFileSync } from 'node:fs';
import { escapeAttribute, escapeText } from 'entities';
import { fromMarkdown } from 'mdast-util-from-markdown';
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
      const validText = text => typeof text === 'string' && Boolean(text.trim());
      const valid = key === 'parameters'
        ? value && typeof value === 'object' && !Array.isArray(value) &&
          Object.keys(value).length > 0 && Object.entries(value).every(([name, text]) => /^\w+$/.test(name) && validText(text))
        : ['description', 'example', 'returns'].includes(key) && validText(value);
      if (!valid) throw new Error('Invalid editorial field ' + key + ' for ' + id);
    }
    const filename = ids.get(id) === 'cpp' ? /^[\w-]+\.cpp$/ : /^[\w-]+\.sma$/;
    if (fields.example && !filename.test(fields.example))
      throw new Error('Expected an SDK sample filename for ' + id);
  }
  return metadata;
}

export function exampleText(filename) {
  return readFileSync(new URL('../examples/' + filename, import.meta.url), 'utf8').trimEnd();
}

export function editorialSummary(description, symbolDirectory) {
  const text = description.replace(/\n+/g, ' ');
  const document = fromMarkdown(text);
  let offset = 0;
  let html = '';
  let plain = '';
  const label = node => node.value ?? node.alt ?? node.children?.map(label).join('') ?? '';

  function visit(node) {
    if (node.type !== 'link') {
      node.children?.forEach(visit);
      return;
    }
    const before = text.slice(offset, node.position.start.offset);
    const encodedLabel = escapeText(label(node));
    const url = node.url;
    const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(url);
    const href = hasScheme || url.startsWith('/') ? url
      : symbolDirectory && url.startsWith('../') ? url.slice(3)
      : symbolDirectory + url;
    plain += before + label(node);
    html += escapeText(before) + (!hasScheme || /^(https?|mailto):/i.test(url)
      ? '<a href="' + escapeAttribute(href || './') + '">' + encodedLabel + '</a>'
      : encodedLabel);
    offset = node.position.end.offset;
  }

  visit(document);
  const rest = text.slice(offset);
  return { html: html + escapeText(rest), plain: plain + rest };
}
