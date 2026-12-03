function element(tagName, children, properties = {}) {
  return {
    type: 'element', tagName, properties,
    children: children.map(child => typeof child === 'string' ? { type: 'text', value: child } : child),
  };
}

/** @returns {import('@expressive-code/core').ExpressiveCodePlugin} */
export default function codeLineNotes() {
  const blockNotes = new WeakMap();
  return {
    name: 'Code line notes',
    hooks: {
      preprocessMetadata({ codeBlock }) {
        const options = codeBlock.metaOptions.list('note');
        if (!options.length) return;
        const notes = [];
        const byLine = new Map();
        for (const option of options) {
          const match = option.kind === 'string' && /^(\d+)(?:-(\d+))?:\s*(\S.*)$/.exec(option.value);
          if (!match) throw new Error('Expected note="line: explanation" or note="start-end: explanation".');
          const start = Number(match[1]);
          const end = Number(match[2] ?? start);
          if (!start || end < start || end > codeBlock.getLines().length) {
            throw new Error('Code note range is outside the block: ' + option.value);
          }
          const note = { start, end, text: match[3] };
          for (let line = start; line <= end; line++) {
            if (byLine.has(line)) throw new Error('Overlapping code notes at line ' + line);
            byLine.set(line, note);
          }
          notes.push(note);
        }
        blockNotes.set(codeBlock, { notes, byLine });
      },
      postprocessRenderedLine({ codeBlock, lineIndex, renderData }) {
        const note = blockNotes.get(codeBlock)?.byLine.get(lineIndex + 1);
        if (!note) return;
        const { properties } = renderData.lineAst;
        properties.dataLineNote = note.text;
        properties.title = note.text;
        const classes = new Set(properties.className);
        if (!classes.has('ins') && !classes.has('del')) classes.add('mark');
        properties.className = [...classes];
      },
      postprocessRenderedBlockGroup({ renderedGroupContents }) {
        for (const { codeBlock, renderedBlockAst } of renderedGroupContents) {
          const data = blockNotes.get(codeBlock);
          if (!data) continue;
          const offset = (codeBlock.metaOptions.getInteger('startLineNumber') ?? 1) - 1;
          const items = data.notes.sort((a, b) => a.start - b.start).map(({ start, end, text }) => {
            const range = start === end ? 'Line ' + (start + offset) : 'Lines ' + (start + offset) + '–' + (end + offset);
            return element('li', [element('strong', [range]), ' · ' + text]);
          });
          renderedBlockAst.children.push(element('details', [
            element('summary', ['Line notes']),
            element('ul', items),
          ], { className: ['code-line-notes'] }));
        }
      },
    },
  };
}
