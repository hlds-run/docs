const commentsAndStrings = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\^[^\r\n]|[^"^\r\n])*"|'(?:\^[^\r\n]|[^'^\r\n])*'/g;
const directives = /^[ \t]*#(?:[^\r\n\\]|\\.)*(?:\\\r?\n(?:[^\r\n\\]|\\.)*)*/gm;
const declarationTokens = /^[ \t]*(?:native|forward|stock|public|new|static|const|enum)\b|[(){}[\]]/gm;
const tag = '(?:[A-Za-z_]\\w*|\\{\\s*[A-Za-z_]\\w*(?:\\s*,\\s*[A-Za-z_]\\w*)*\\s*\\})';
const functionHead = new RegExp(
  '^(native|forward|stock|public)\\s+(?:' + tag + ':\\s*)?(?:\\[[^\\]\\r\\n]+\\]\\s*)?' +
  '(operator[-+*/%!=<>]+|[A-Za-z_]\\w*)\\s*\\(',
);
const parameterName = new RegExp(
  '^(?:(?:const\\s+)|(?:&\\s*))*(?:' + tag + ':\\s*)?([A-Za-z_]\\w*|\\.\\.\\.)(?:\\s*\\[[^\\]]*\\])*$',
);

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

function docFieldText(parts) {
  // SDK comments use both wrapped prose and unmarked lists of values.
  const bullet = /^(?:[-+*]|\d+[.)]|\(\d+\))[ \t]/;
  const value = /^(?:"[^"]+"|[<>=+-]*\w+(?:\[\])*(?:, \w+(?:\[\])*)*)[ \t]+[-=][ \t]/;
  const label = /^(?:"[^"]+"|[A-Z]\w*|[<>=+-]*\d+)[ \t]*:(?:[ \t]|$)/;
  const outcome = /^[+-]?\d+[ \t]+(?:if|on|for|when|otherwise)\b/;
  let text = '';
  let previous;
  let blockIndent;
  for (const part of parts) {
    if (!part.text || part.text === '-') {
      if (previous) text += '\n';
      previous = undefined;
      blockIndent = undefined;
      continue;
    }

    const startsItem = bullet.test(part.text);
    if (blockIndent !== undefined && part.indent < blockIndent) {
      text += '\n\n';
      blockIndent = undefined;
    } else if (previous) {
      if ((previous.text.endsWith(':') || startsItem) && part.indent > previous.indent) {
        blockIndent = part.indent;
      }
      const startsLine = startsItem || value.test(part.text) || label.test(part.text) || outcome.test(part.text);
      text += startsLine || part.indent === blockIndent ? '\n' : ' ';
    } else if (text) {
      text += '\n';
    }
    text += part.text;
    previous = part;
  }
  return text.trim();
}

function docsFields(comment, { includeParts = false } = {}) {
  const fields = [{ tag: 'summary', parts: [] }];
  for (const raw of (comment ?? '').replace(/^\/\*\*|\*\/$/g, '').split('\n')) {
    const line = raw.replace(/^\s*\*[ \t]?/, '').trimEnd();
    const match = /^\s*@(param\s+\S+|\w+)\s*/.exec(line);
    if (match) fields.push({ tag: match[1].replace(/\s+/, ' '), parts: [] });
    const text = match ? line.slice(match[0].length) : line.trimStart();
    fields.at(-1).parts.push({ text, indent: line.length - text.length });
  }
  return fields.map(({ tag, parts }) => ({ tag, text: docFieldText(parts), ...(includeParts ? { parts } : {}) }));
}

export function parseSource(source, path, firstLine = 1, { declarationOnly = false, includeCallableShape = false } = {}) {
  // Preserve every offset and quoted default while removing upstream prose.
  if (declarationOnly) source = source.replace(commentsAndStrings, text => text.startsWith('/') ? blank(text) : text)
    .replace(/^([ \t]*#pragma[ \t]+deprecated)([^\r\n]*)/gm, (_, pragma, message) => pragma + blank(message));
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

  const openSections = [];
  const sections = [];
  for (const comment of comments) {
    if (!comment.text.startsWith('/**') || !/@(?:end)?section\b/.test(comment.text)) continue;
    for (const { tag, text } of docsFields(comment.text)) {
      if (tag === 'section') {
        if (!text) reject(comment.start, 'missing @section title');
        const [title, ...paragraphs] = text.split('\n\n');
        openSections.push({
          start: comment.end,
          marker: comment.start,
          title: title.replace(/\n/g, ' '),
          ...(paragraphs.length ? { description: paragraphs.join('\n\n') } : {}),
        });
      } else if (tag === 'endsection') {
        const opened = openSections.pop();
        if (!opened) reject(comment.start, '@endsection without a matching @section');
        else if (opened.title) {
          const { start, marker, ...section } = opened;
          sections.push({ start, end: comment.start, section: { ...section, line: lineAt(marker) } });
        }
      }
    }
  }
  for (const { marker } of openSections) reject(marker, '@section without a matching @endsection');
  // Prefer the innermost complete range when sections are nested.
  sections.sort((a, b) => b.start - a.start);

  function precedingDocumentation(offset) {
    const previous = comments.findLast(comment => comment.end <= offset && comment.text.startsWith('/**'));
    if (!previous) return [];
    const gap = code.slice(previous.end, offset);
    return gap.replace(pragmaPattern, '').trim() ? [] : docsFields(previous.text);
  }

  function blockField(offset) {
    const previous = comments.findLast(comment => comment.end <= offset);
    if (!previous?.text.startsWith('/*') || source.slice(previous.end, offset).trim()) return null;
    const lineStart = source.lastIndexOf('\n', previous.start - 1) + 1;
    if (source.slice(lineStart, previous.start).trim()) return null;
    const fields = docsFields(previous.text.replace(/^\/\*(?!\*)/, '/**'), { includeParts: true });
    return fields.find(field => field.tag === 'summary' && field.text);
  }

  function blockHeading(offset) {
    return blockField(offset)?.text.replace(/\n+/g, ' ') || null;
  }

  function macroHeading(offset) {
    const field = blockField(offset);
    if (!field?.text) return null;
    // An explicit example section that starts with an array assignment contains
    // line-oriented snippets. Keep their indentation and blank lines as written.
    const exampleStart = field.parts.findIndex(({ text }, index) =>
      /^Examples?:$/i.test(text) && /^\w+\[\][ \t]*=/.test(field.parts.slice(index + 1).find(part => part.text)?.text ?? ''));
    const prose = exampleStart === -1 ? field.text : docFieldText(field.parts.slice(0, exampleStart));
    const examples = exampleStart === -1 ? undefined : field.parts.slice(exampleStart + 1)
      .map(({ text, indent }) => text ? ' '.repeat(indent) + text : '').join('\n').trim();
    const routeTitle = field.text.replace(/\n+/g, ' ').split(/\.\s/)[0];
    const [firstParagraph, ...paragraphs] = prose.split('\n\n');
    const title = examples ? firstParagraph.split(/\.\s/)[0] : routeTitle;
    const documentation = title === firstParagraph && paragraphs.length ? paragraphs.join('\n\n') : prose;
    return { documentation, examples, routeTitle, title, sourceText: field.text };
  }

  function trailingDocumentation(end) {
    const index = comments.findIndex(comment => comment.start >= end);
    const next = comments[index];
    if (!next || !/^[ \t]*,?[ \t]*$/.test(source.slice(end, next.start))) return null;
    const commentText = text => text.replace(/^\/\/|^\/\*+|\*\/$/g, '').trim();
    const lines = [commentText(next.text)];
    if (next.text.startsWith('//') && lines[0]) {
      // Only treat uninterrupted, column-aligned // comments as continuations.
      const lineStart = source.lastIndexOf('\n', next.start - 1) + 1;
      const indentation = source.slice(lineStart, next.start).replace(/[^\t]/g, ' ');
      let previous = next;
      for (let cursor = index + 1; cursor < comments.length; cursor++) {
        const comment = comments[cursor];
        const gap = source.slice(previous.end, comment.start);
        const text = commentText(comment.text);
        if (!comment.text.startsWith('//') || !text || (gap !== '\n' + indentation && gap !== '\r\n' + indentation)) break;
        lines.push(text);
        previous = comment;
      }
    }
    return lines.join(' ') || null;
  }

  function record(kind, name, start, end, parameterNames = [], inheritedDocs = [], group) {
    const fields = precedingDocumentation(start);
    const field = tag => fields.find(entry => entry.tag === tag)?.text || null;
    const inherited = inheritedDocs.find(entry => entry.tag === 'summary')?.text || null;
    const pragma = /(?:^|\n)[ \t]*#pragma[ \t]+deprecated[ \t]*([^\r\n]*)[\r\n][ \t]*$/.exec(source.slice(0, start));
    const deprecation = [...new Set([field('deprecated'), pragma?.[1]?.trim()].filter(Boolean))].join(' ') ||
      (pragma || fields.some(entry => entry.tag === 'deprecated') ? 'Deprecated upstream.' : null);
    const notes = fields.filter(entry => ['note', 'error', 'extra'].includes(entry.tag) && entry.text);
    const noReturn = fields.some(entry => entry.tag === 'noreturn');
    const section = sections.find(range => range.start <= start && end <= range.end)?.section;
    const entry = {
      kind, name,
      signature: source.slice(start, end).trimEnd(),
      location: { path, line: lineAt(start) },
      documentation: (kind === 'macro' || kind === 'constant' ? trailingDocumentation(end) : null) ??
        field('summary') ?? inherited ?? (kind !== 'macro' ? blockHeading(start) : null),
      params: parameterNames.map(name => ({ name, description: field('param ' + name) })),
      returns: field('return'),
      deprecation,
      ...(notes.length ? { notes } : {}),
      ...(noReturn ? { noReturn } : {}),
      ...(group ? { group } : {}),
      ...(section ? { section } : {}),
    };
    records.push(entry);
    return entry;
  }

  function parseFunction(start) {
    const header = functionHead.exec(structural.slice(start));
    if (!header) return false;
    const [, kind, name] = header;
    const open = start + header[0].length - 1;
    const close = balancedEnd(structural, open, '(', ')');
    const tail = close < 0 ? '' : structural.slice(close + 1);
    const prototype = kind === 'native' || kind === 'forward';
    const terminator = prototype ? /^\s*(?:=\s*[A-Za-z_]\w*\s*)?;/.exec(tail) : /^\s*(?:\{|return\b)/.exec(tail);
    if (!terminator) {
      reject(start, 'unsupported declaration or terminator');
      return true;
    }
    const params = [];
    const shape = [];
    for (const [from, to] of splitDeclarations(code, open + 1, close, ',')) {
      const parameter = code.slice(from, to).trim();
      if (!parameter && open + 1 === from && to === close) continue;
      const [[nameStart, nameEnd]] = splitDeclarations(code, from, to, '=');
      const declarator = code.slice(nameStart, nameEnd).trim();
      const name = parameterName.exec(declarator)?.[1];
      if (!name || /^[ \t]*#/m.test(code.slice(from, to))) {
        reject(start, 'unsupported parameter: ' + source.slice(from, to).trim());
        return true;
      }
      params.push(name);
      if (includeCallableShape && prototype) {
        const assignment = code.slice(nameEnd, to).trimStart();
        shape.push({
          name,
          declarator,
          const: /\bconst\b/.test(declarator),
          reference: declarator.includes('&'),
          tag: /(?:\{[^}]+\}|[A-Za-z_]\w*)\s*:/.exec(declarator)?.[0].slice(0, -1).trim() ?? null,
          dimensions: [...declarator.matchAll(/\[([^\]]*)\]/g)].map(([, size]) => size.trim()),
          default: assignment.startsWith('=') ? source.slice(nameEnd + code.slice(nameEnd, to).indexOf('=') + 1, to).trim() : null,
          variadic: name === '...',
        });
      }
    }
    const group = name.startsWith('operator') && !/^\w+$/.test(name)
      ? { id: 'operators', title: 'Float operators', kind: 'operator' }
      : undefined;
    const entry = record(kind, name, start, prototype ? close + 1 + terminator[0].length : close + 1, params, [], group);
    if (includeCallableShape && prototype) {
      const prefix = structural.slice(start + kind.length, open - name.length).trim();
      entry.callable = {
        returnTag: /^(\{[^}]+\}|[A-Za-z_]\w*)\s*:/.exec(prefix)?.[1] ?? null,
        alias: /=\s*([A-Za-z_]\w*)\s*;/.exec(terminator[0])?.[1] ?? null,
        parameters: shape,
      };
    }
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
    const groupDocumentation = precedingDocumentation(start);
    const group = {
      id: header[1] ?? 'enum-L' + lineAt(start),
      title: header[1] ?? blockHeading(start) ?? 'Enumeration at line ' + lineAt(start),
      documentation: blockHeading(start),
      kind: 'enum',
      line: lineAt(start),
      endLine: lineAt(end),
    };
    if (header[1]) record('enum', header[1], start, end + 1 + suffix, [], [], group);
    for (const [from, to] of splitDeclarations(structural, start + header[0].length, end, ',')) {
      const part = structural.slice(from, to);
      const leading = part.search(/\S/);
      if (leading < 0) continue;
      const name = /^([A-Za-z_]\w*)\s*(?:[=\[]|$)/.exec(part.trim())?.[1];
      if (!name) {
        reject(from + leading, 'unsupported enum member');
        continue;
      }
      record('constant', name, from + leading, from + part.trimEnd().length, [], groupDocumentation, group);
    }
  }

  const macroBlocks = [];
  let previousMacroEnd = 0;
  for (const directive of code.matchAll(directives)) {
    const name = /^[ \t]*#[ \t]*define\s+([A-Za-z_]\w*)\b/.exec(directive[0])?.[1];
    if (name && !/^_\w+_included$/.test(name)) {
      const start = directive.index + directive[0].indexOf('#');
      const end = directive.index + directive[0].trimEnd().length;
      const entry = record('macro', name, start, end);
      const gap = source.slice(previousMacroEnd, start);
      const lineTail = gap.indexOf('\n');
      const continues = lineTail >= 0 && /^[ \t]*$/.test(gap.slice(lineTail + 1));
      if (!continues || !macroBlocks.length) macroBlocks.push({ heading: macroHeading(start), entries: [] });
      macroBlocks.at(-1).entries.push(entry);
      previousMacroEnd = end;
    }
  }
  for (const { heading, entries } of macroBlocks) {
    if (entries.length < 2) continue;
    let prefix = '';
    for (const part of entries[0].name.split('_').slice(0, -1)) {
      const candidate = prefix + part + '_';
      if (!entries.every(entry => entry.name.startsWith(candidate))) break;
      prefix = candidate;
    }
    if (!heading && !prefix) continue;
    const line = entries[0].location.line;
    const title = heading?.title || prefix.slice(0, -1) + ' macros';
    const slug = (heading?.routeTitle || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    const group = { id: 'macros-' + (slug || 'group') + '-L' + line, title, documentation: heading?.documentation ?? null,
      examples: heading?.examples, kind: 'macro', line,
      endLine: entries.at(-1).location.line + entries.at(-1).signature.split('\n').length - 1 };
    for (const entry of entries) {
      if (heading?.examples && entry.documentation === heading.sourceText) entry.documentation = group.documentation;
      entry.group = group;
    }
  }

  let depth = 0;
  for (const token of structural.matchAll(declarationTokens)) {
    const word = token[0].trim();
    if (['{', '(', '['].includes(word)) depth++;
    else if (['}', ')', ']'].includes(word)) depth--;
    else if (depth === 0) {
      const start = token.index + token[0].length - word.length;
      if (word === 'enum') parseEnum(start);
      else if (!parseFunction(start)) {
        const definition = /^(?:(?:public|stock|new|static)\s+)*(?:(const)\s+)?(?:[A-Za-z_]\w*:\s*)?([A-Za-z_]\w*)\s*(?=[=;\[])/.exec(structural.slice(start));
        if (!definition) {
          reject(start, 'unsupported declaration');
          continue;
        }
        const [[, end]] = splitDeclarations(structural, start, structural.length, ';');
        if (end === structural.length) reject(start, 'missing declaration terminator');
        else record(definition[1] || word === 'const' ? 'constant' : 'variable', definition[2], start, end + 1);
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

