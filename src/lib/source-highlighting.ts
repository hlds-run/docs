import { HighlightStyle, StreamLanguage, foldService, syntaxHighlighting } from '@codemirror/language';
import { StateField, type Text } from '@codemirror/state';
import { highlightCode, tagHighlighter, Tag, tags } from '@lezer/highlight';
import pawnRoleColors from '../../syntax/pawn-role-colors.json' with { type: 'json' };

const docTag = /^\s*(?:\/\*\*\s*|\*+\s*)?(@[a-z][\w-]*)/i;
const pawnString = /"(?:\^[^\r\n]|[^"^\r\n])*"?|'(?:\^[^\r\n]|[^'^\r\n])*'?/;
const pawnFormat = /%[-0]*\d*(?:\.\d*)?[abcdfilnNsuxXL]/;
const formatSpecifier = Tag.define(tags.string);
const deprecatedTag = Tag.define(tags.annotation);
const pawnPublicModifier = Tag.define(tags.keyword);
const pawnStockModifier = Tag.define(tags.keyword);
const pawnConstModifier = Tag.define(tags.keyword);
const pawnDeclaration = Tag.define(tags.keyword);
const pawnTypeTag = Tag.define(tags.typeName);
const pawnStructure = new RegExp([
  /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/.source,
  pawnString.source,
  '[{}]',
].join('|'), 'g');

const pawn = StreamLanguage.define({
  startState: (): { comment: 'doc' | 'block' | null; stringEnd: number } => ({ comment: null, stringEnd: 0 }),
  tokenTable: { formatSpecifier, deprecatedTag, pawnPublicModifier, pawnStockModifier, pawnConstModifier, pawnDeclaration, pawnTypeTag },
  token(stream, state) {
    if (state.stringEnd) {
      const escaped = stream.match(/%%|\^[^\r\n]/);
      const placeholder = !escaped && stream.match(pawnFormat);
      if (!escaped && !placeholder) {
        const next = stream.string.slice(stream.pos + 1, state.stringEnd).search(/[%^]/);
        stream.pos = next < 0 ? state.stringEnd : stream.pos + 1 + next;
      }
      if (stream.pos >= state.stringEnd) state.stringEnd = 0;
      return placeholder ? 'formatSpecifier' : 'string';
    }
    if (!state.comment && stream.match('/*')) {
      state.comment = stream.peek() === '*' && !stream.match('*/', false) ? 'doc' : 'block';
      return 'blockComment';
    }
    if (state.comment) {
      const tag = state.comment === 'doc' ? docTag.exec(stream.string) : null;
      if (tag) {
        const start = tag[0].length - tag[1].length;
        if (stream.pos < start) {
          stream.pos = start;
          return 'blockComment';
        }
        if (stream.pos === start) {
          stream.match(tag[1]);
          return tag[1].toLowerCase() === '@deprecated' ? 'deprecatedTag' : 'annotation';
        }
      }
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.comment = null;
      } else {
        stream.skipToEnd();
      }
      return 'blockComment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'lineComment';
    }
    if (stream.match(/#pragma[ \t]+deprecated\b/)) return 'deprecatedTag';
    if (stream.match(/#[a-z_]\w*/i)) return 'meta';
    if (stream.match(pawnString)) {
      const text = stream.current();
      if (text.startsWith('"') && text.includes('%')) {
        state.stringEnd = stream.pos;
        stream.pos = stream.start + 1;
      }
      return 'string';
    }
    if (stream.match(/(?:0x[\da-f]+|0b[01]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i)) return 'number';
    if (stream.match(/[a-z_@][\w@]*/i)) {
      const word = stream.current();
      if (word === 'public') return 'pawnPublicModifier';
      if (word === 'stock') return 'pawnStockModifier';
      if (word === 'const') return 'pawnConstModifier';
      if (word === 'new') return 'pawnDeclaration';
      if (/^(?:break|case|continue|default|do|else|enum|for|forward|if|native|return|sizeof|static|switch|while)$/.test(word)) return 'keyword';
      if (/^(?:true|false)$/.test(word)) return 'bool';
      if (stream.peek() === ':') return 'pawnTypeTag';
      if (stream.match(/\s*\(/, false)) return 'variableName.function';
      return null;
    }
    stream.next();
    return null;
  },
});

function findPawnFoldRanges(doc: Text) {
  const ranges = new Map<number, { from: number; to: number }>();
  const braces: number[] = [];
  function addFold(from: number, to: number) {
    const line = doc.lineAt(from - 1);
    if (to <= line.to || (ranges.get(line.from)?.to ?? -1) >= to) return;
    ranges.set(line.from, { from, to });
  }
  for (const match of doc.toString().matchAll(pawnStructure)) {
    const [token] = match;
    const start = match.index;
    if (token === '{') {
      braces.push(start);
    } else if (token === '}') {
      const opener = braces.pop();
      if (opener !== undefined) addFold(opener + 1, start);
    } else if (token.startsWith('/*') && token.endsWith('*/')) {
      const openingLength = token.startsWith('/**') ? 3 : 2;
      addFold(start + openingLength, start + token.length - 2);
    }
  }
  return ranges;
}

const pawnFoldRanges = StateField.define({
  create: state => findPawnFoldRanges(state.doc),
  update: (ranges, transaction) => transaction.docChanged ? findPawnFoldRanges(transaction.newDoc) : ranges,
});
const roleColor = ({ light, dark }: { light: string; dark: string }) => `light-dark(${light}, ${dark})`;
const colorRules = [
  { tag: pawnPublicModifier, color: roleColor(pawnRoleColors.public) },
  { tag: pawnStockModifier, color: roleColor(pawnRoleColors.stock) },
  { tag: pawnConstModifier, color: roleColor(pawnRoleColors.const) },
  { tag: pawnDeclaration, color: roleColor(pawnRoleColors.declaration) },
  { tag: pawnTypeTag, color: roleColor(pawnRoleColors.typeTag) },
  { tag: tags.comment, color: 'light-dark(#59636e, #a0a8b3)' },
  { tag: [tags.keyword, tags.operatorKeyword, tags.meta, tags.processingInstruction], color: 'light-dark(#a3122c, #ff8b87)' },
  { tag: [tags.string, tags.character], color: 'light-dark(#075837, #9ae6bd)' },
  { tag: [tags.number, tags.bool, tags.typeName], color: 'light-dark(#075498, #8bc9ff)' },
  { tag: [tags.annotation, tags.function(tags.variableName)], color: 'light-dark(#6436a3, #d6afff)' },
  { tag: formatSpecifier, color: 'light-dark(#8c4103, #ffd089)', fontWeight: '600' },
  { tag: deprecatedTag, color: 'light-dark(#9a1a28, #ffc0c4)', backgroundColor: 'light-dark(#fce3e6, #53272e)', fontWeight: '700' },
];
const colors = HighlightStyle.define(colorRules);
const tokenColors = tagHighlighter(colorRules.map(({ tag }, index) => ({ tag, class: String(index) })));

export async function highlightedSnippet(code: string, language: 'pawn' | 'cpp') {
  const languageParser = language === 'pawn' ? pawn.parser : (await import('@codemirror/lang-cpp')).cpp().language.parser;
  const fragment = document.createDocumentFragment();
  highlightCode(code, languageParser.parse(code), tokenColors, (value, classes) => {
    const rule = classes && colorRules[Number(classes.split(' ')[0])];
    if (!rule) {
      fragment.append(value);
      return;
    }
    const token = document.createElement('span');
    token.style.color = rule.color;
    if (rule.fontWeight) token.style.fontWeight = rule.fontWeight;
    if (rule.backgroundColor) token.style.backgroundColor = rule.backgroundColor;
    token.textContent = value;
    fragment.append(token);
  }, () => fragment.append('\n'));
  return fragment;
}

export async function codeHighlighting(language: 'pawn' | 'cpp') {
  if (language === 'cpp') {
    const { cpp } = await import('@codemirror/lang-cpp');
    return [cpp(), syntaxHighlighting(colors)];
  }
  return [pawn, syntaxHighlighting(colors), pawnFoldRanges, foldService.of((state, lineStart) => {
    return state.field(pawnFoldRanges).get(lineStart) ?? null;
  })];
}
