import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const pawn = StreamLanguage.define({
  startState: () => ({ inComment: false }),
  token(stream, state) {
    if (state.inComment || stream.match('/*')) {
      state.inComment = !stream.skipTo('*/');
      if (state.inComment) stream.skipToEnd();
      else stream.match('*/');
      return 'blockComment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'lineComment';
    }
    if (stream.match(/#[a-z_]\w*/i)) return 'meta';
    if (stream.match(/"(?:\^.|[^"^])*(?:"|$)|'(?:\^.|[^'^])*(?:'|$)/)) return 'string';
    if (stream.match(/(?:0x[\da-f]+|0b[01]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i)) return 'number';
    if (stream.match(/[a-z_@][\w@]*/i)) {
      const word = stream.current();
      if (/^(?:break|case|const|continue|default|do|else|enum|for|forward|if|native|new|public|return|sizeof|static|stock|switch|while)$/.test(word)) return 'keyword';
      if (/^(?:true|false)$/.test(word)) return 'bool';
      if (stream.peek() === ':') return 'typeName';
      if (stream.match(/\s*\(/, false)) return 'variableName.function';
      return null;
    }
    stream.next();
    return null;
  },
});

const colors = HighlightStyle.define([
  { tag: tags.comment, color: 'light-dark(#59636e, #a0a8b3)' },
  { tag: [tags.keyword, tags.operatorKeyword, tags.meta, tags.processingInstruction], color: 'light-dark(#a3122c, #ff8b87)' },
  { tag: [tags.string, tags.character], color: 'light-dark(#075837, #9ae6bd)' },
  { tag: [tags.number, tags.bool, tags.typeName], color: 'light-dark(#075498, #8bc9ff)' },
  { tag: tags.function(tags.variableName), color: 'light-dark(#6436a3, #d6afff)' },
]);

export async function sourceHighlighting(path: string) {
  const language = path.endsWith('.inc') ? pawn : (await import('@codemirror/lang-cpp')).cpp();
  return [language, syntaxHighlighting(colors)];
}
