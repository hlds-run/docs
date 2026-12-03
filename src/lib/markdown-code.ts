import type { Range } from '@codemirror/state';
import { Decoration, EditorView, hoverTooltip, lineNumbers } from '@codemirror/view';
import { codeHighlighting, createCodeViewer } from './code-viewer';

function shikiDecorations(lines: string[], elements: HTMLElement[]) {
  const marks: Range<Decoration>[] = [];
  let offset = 0;
  for (const [index, element] of elements.entries()) {
    if (lines[index]) {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let from = offset;
      while (walker.nextNode()) {
        const text = walker.currentNode;
        const to = from + (text.textContent?.length ?? 0);
        const style = text.parentElement?.closest('span[style^="--0:"]')?.getAttribute('style');
        if (style && from < to) {
          marks.push(Decoration.mark({ class: 'markdown-code-token', attributes: { style } }).range(from, to));
        }
        from = to;
      }
    }
    offset += lines[index].length + 1;
  }
  return EditorView.decorations.of(Decoration.set(marks));
}

function lineAnnotations(lines: string[], rows: HTMLElement[]) {
  const decorations: Range<Decoration>[] = [];
  let offset = 0;
  for (const [index, row] of rows.entries()) {
    const marker = ['ins', 'del', 'mark'].find(kind => row.classList.contains(kind));
    if (marker) decorations.push(Decoration.line({ class: 'cm-code-marker-' + marker }).range(offset));
    offset += lines[index].length + 1;
  }
  return [
    EditorView.decorations.of(Decoration.set(decorations)),
    ...(rows.some(row => row.dataset.lineNote) ? [hoverTooltip((view, position) => {
      const line = view.state.doc.lineAt(position);
      const note = rows[line.number - 1].dataset.lineNote;
      if (!note) return null;
      return {
        pos: line.from,
        end: line.to,
        above: true,
        arrow: true,
        create() {
          const dom = document.createElement('div');
          dom.className = 'cm-code-line-note';
          dom.textContent = note;
          return { dom };
        },
      };
    })] : []),
  ];
}

export async function mountMarkdownCode(pre: HTMLPreElement) {
  const elements = [...pre.querySelectorAll<HTMLElement>('.ec-line .code')];
  if (!elements.length) return;
  const lines = elements.map(({ textContent }) => textContent === '\n' ? '' : textContent ?? '');
  const rows = elements.map(element => element.closest<HTMLElement>('.ec-line')!);
  const title = pre.closest('.frame')?.querySelector('.header .title')?.textContent?.trim();
  const language = pre.dataset.language ?? 'text';
  const firstLine = Number(pre.querySelector('.ln')?.textContent) || 1;
  const editorLanguage = language === 'pawn' ? 'pawn' : (['c', 'cpp', 'c++'].includes(language) ? 'cpp' : undefined);
  const extensions = editorLanguage ? await codeHighlighting(editorLanguage) : [shikiDecorations(lines, elements)];
  extensions.push(...lineAnnotations(lines, rows));
  const host = document.createElement('div');
  host.className = 'markdown-code-editor not-content';
  pre.after(host);
  try {
    const view = createCodeViewer(host, lines.join('\n'), title || (language === 'text' ? 'Code block' : `${language} code block`),
      extensions, lineNumbers({ formatNumber: line => String(firstLine + line - 1) }));
    pre.classList.add('markdown-code-static');
    view.scrollDOM.scrollLeft = pre.scrollLeft;
    pre.hidden = true;
    return {
      content: view.contentDOM,
      destroy() {
        const scrollLeft = view.scrollDOM.scrollLeft;
        view.destroy();
        host.remove();
        pre.hidden = false;
        pre.scrollLeft = scrollLeft;
      },
    };
  } catch (error) {
    host.remove();
    throw error;
  }
}
