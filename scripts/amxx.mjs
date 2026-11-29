import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const snapshot = new URL('../sdk/amxx/1.9.0.5303/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', snapshot)));
const commentsAndStrings = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\^[^\r\n]|[^"^\r\n])*"|'(?:\^[^\r\n]|[^'^\r\n])*'/g;
const directives = /^[ \t]*#(?:[^\r\n\\]|\\.)*(?:\\\r?\n(?:[^\r\n\\]|\\.)*)*/gm;
const declarationTokens = /^[ \t]*(?:native|forward|stock|public|new|static|const|enum)\b|[(){}]/gm;

function blank(text) {
  return text.replace(/[^\r\n]/g, ' ');
}

function balancedEnd(code, start, open, close) {
  let depth = 0;
  for (let index = start; index < code.length; index++) {
    if (code[index] === open) depth++;
    if (code[index] === close && --depth === 0) return index;
  }
  return -1;
}

function splitDeclarations(code, start, end, delimiter) {
  const spans = [];
  let depth = 0;
  let first = start;
  for (let index = start; index < end; index++) {
    const char = code[index];
    if (char === delimiter && depth === 0) {
      spans.push([first, index]);
      first = index + 1;
    }
    if ('([{'.includes(char)) depth++;
    if (')]}'.includes(char)) depth--;
  }
  spans.push([first, end]);
  return spans;
}

function docsFields(comment) {
  const fields = [{ tag: 'summary', parts: [] }];
  for (const raw of (comment ?? '').replace(/^\/\*\*|\*\/$/g, '').split('\n')) {
    const line = raw.replace(/^\s*\*?\s?/, '').trim();
    const match = /^@(param\s+\S+|\w+)\s*(.*)$/.exec(line);
    if (match) fields.push({ tag: match[1].replace(/\s+/, ' '), parts: [] });
    const text = match ? match[2] : line;
    if (text) fields.at(-1).parts.push(text);
  }
  return fields.map(({ tag, parts }) => ({ tag, text: parts.join(' ') }));
}

export function parseSource(source, path, firstLine = 1) {
  const comments = [];
  const code = source.replace(commentsAndStrings, (text, start) => {
    if (!text.startsWith('/')) return text.replace(/[^\r\n]/g, '~');
    comments.push({ text, start, end: start + text.length });
    return blank(text);
  });
  const structural = code.replace(directives, blank);
  const records = [];
  const diagnostics = [];
  const lineAt = offset => firstLine + source.slice(0, offset).split('\n').length - 1;
  const reject = (offset, reason) => diagnostics.push(`${path}:${lineAt(offset)}: ${reason}`);
  const pragmaPattern = /^[ \t]*#pragma[ \t]+deprecated(?:[ \t]+([^\r\n]*))?[ \t]*$/m;

  function precedingDocumentation(offset) {
    const previous = comments.findLast(comment => comment.end <= offset && comment.text.startsWith('/**'));
    if (!previous) return [];
    const gap = code.slice(previous.end, offset);
    return gap.replace(pragmaPattern, '').trim() ? [] : docsFields(previous.text);
  }

  function trailingDocumentation(end) {
    const next = comments.find(comment => comment.start >= end);
    if (!next || !/^[ \t]*,?[ \t]*$/.test(source.slice(end, next.start))) return null;
    return next.text.replace(/^\/\/|^\/\*+|\*\/$/g, '').trim() || null;
  }

  function record(kind, name, start, end, parameterNames = [], inheritedDocs = []) {
    const fields = precedingDocumentation(start);
    const field = tag => fields.find(entry => entry.tag === tag)?.text || null;
    const inherited = inheritedDocs.find(entry => entry.tag === 'summary')?.text || null;
    const pragma = /(?:^|\n)[ \t]*#pragma[ \t]+deprecated[ \t]*([^\r\n]*)[\r\n][ \t]*$/.exec(source.slice(0, start));
    const deprecation = [...new Set([field('deprecated'), pragma?.[1]?.trim()].filter(Boolean))].join(' ') ||
      (pragma || fields.some(entry => entry.tag === 'deprecated') ? 'Deprecated upstream.' : null);
    const notes = fields.filter(entry => ['note', 'error', 'extra'].includes(entry.tag) && entry.text);
    const noReturn = fields.some(entry => entry.tag === 'noreturn');
    records.push({
      schemaVersion: 1, sdk: manifest.sdk, version: manifest.version, kind, name,
      signature: source.slice(start, end).trimEnd(),
      location: { path, line: lineAt(start) },
      documentation: (kind === 'macro' || kind === 'constant' ? trailingDocumentation(end) : null) ?? field('summary') ?? inherited,
      params: parameterNames.map(name => ({ name, description: field('param ' + name) })),
      returns: field('return'),
      deprecation,
      ...(notes.length ? { notes } : {}),
      ...(noReturn ? { noReturn } : {}),
    });
  }

  function parseFunction(start) {
    const header = /^(native|forward|stock|public)\s+(?:[A-Za-z_]\w*:\s*)?([A-Za-z_]\w*)\s*\(/.exec(structural.slice(start));
    if (!header) return false;
    const [, kind, name] = header;
    const open = start + header[0].length - 1;
    const close = balancedEnd(structural, open, '(', ')');
    const terminator = close < 0 ? null : /^\s*([;{])/.exec(structural.slice(close + 1));
    if (!terminator || (['native', 'forward'].includes(kind) ? terminator[1] !== ';' : terminator[1] !== '{')) {
      reject(start, 'unsupported declaration or terminator');
      return true;
    }
    const params = [];
    for (const [from, to] of splitDeclarations(code, open + 1, close, ',')) {
      const parameter = code.slice(from, to).trim();
      if (!parameter && open + 1 === from && to === close) continue;
      const [[nameStart, nameEnd]] = splitDeclarations(code, from, to, '=');
      const declarator = code.slice(nameStart, nameEnd).trim();
      const name = /^(?:(?:const\s+)|(?:&\s*))*(?:[A-Za-z_]\w*:\s*)?([A-Za-z_]\w*|\.\.\.)(?:\s*\[[^\]]*\])*$/.exec(declarator)?.[1];
      if (!name || /^[ \t]*#/m.test(code.slice(from, to))) {
        reject(start, 'unsupported parameter: ' + source.slice(from, to).trim());
        return true;
      }
      params.push(name);
    }
    record(kind, name, start, terminator[1] === ';' ? close + 1 + terminator[0].length : close + 1, params);
    return true;
  }

  function parseEnum(start) {
    const header = /^enum(?:\s+([A-Za-z_]\w*))?(?:\s*\([^()\r\n]*\))?\s*\{/.exec(structural.slice(start));
    const end = header && balancedEnd(structural, start + header[0].length - 1, '{', '}');
    if (end === null || end < 0) {
      reject(start, 'unsupported enum declaration');
      return;
    }
    const suffix = /^[ \t]*;/.exec(structural.slice(end + 1))?.[0].length ?? 0;
    if (header[1]) record('enum', header[1], start, end + 1 + suffix);
    const groupDocumentation = precedingDocumentation(start);
    for (const [from, to] of splitDeclarations(structural, start + header[0].length, end, ',')) {
      const part = structural.slice(from, to);
      const leading = part.search(/\S/);
      if (leading < 0) continue;
      const name = /^([A-Za-z_]\w*)\s*(?:[=\[]|$)/.exec(part.trim())?.[1];
      if (!name) {
        reject(from + leading, 'unsupported enum member');
        continue;
      }
      record('constant', name, from + leading, from + part.trimEnd().length, [], groupDocumentation);
    }
  }

  for (const directive of code.matchAll(directives)) {
    const name = /^[ \t]*#[ \t]*define\s+([A-Za-z_]\w*)\b/.exec(directive[0])?.[1];
    if (name && !/^_\w+_included$/.test(name)) {
      const start = directive.index + directive[0].indexOf('#');
      record('macro', name, start, directive.index + directive[0].trimEnd().length);
    }
  }

  let depth = 0;
  for (const token of structural.matchAll(declarationTokens)) {
    const word = token[0].trim();
    if (word === '{' || word === '(') depth++;
    else if (word === '}' || word === ')') depth--;
    else if (depth === 0) {
      const start = token.index + token[0].length - word.length;
      if (word === 'enum') parseEnum(start);
      else if (!parseFunction(start)) {
        const constant = /^(?:(?:public|stock|new|static)\s+)*const\s+(?:[A-Za-z_]\w*:\s*)?([A-Za-z_]\w*)\b/.exec(structural.slice(start));
        if (!constant) {
          reject(start, 'unsupported declaration');
          continue;
        }
        const [[, end]] = splitDeclarations(structural, start, structural.length, ';');
        if (end === structural.length) reject(start, 'missing constant terminator');
        else record('constant', constant[1], start, end + 1);
      }
    }
  }
  return { records, diagnostics };
}

export function parseSelection(text, path, firstLine) {
  const { records, diagnostics } = parseSource(text, path, firstLine);
  if (diagnostics.length) throw new Error(diagnostics.join('\n'));
  if (records.length !== 1) throw new Error(`${path}:${firstLine}: expected one declaration`);
  return records[0];
}

export function extract({ report = console.warn } = {}) {
  return manifest.sources.flatMap(path => {
    const source = readFileSync(new URL(path, snapshot), 'utf8');
    const result = parseSource(source, path);
    result.diagnostics.forEach(report);
    return result.records;
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(extract(), null, 2));
}
