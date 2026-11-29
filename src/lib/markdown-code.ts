import type { Range } from '@codemirror/state';
import { Decoration, EditorView, lineNumbers } from '@codemirror/view';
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

export async function mountMarkdownCode(pre: HTMLPreElement) {
  const elements = [...pre.querySelectorAll<HTMLElement>('.ec-line .code')];
  if (!elements.length) return;
  const lines = elements.map(({ textContent }) => textContent === '\n' ? '' : textContent ?? '');
  const language = pre.dataset.language ?? 'text';
  const firstLine = Number(pre.querySelector('.ln')?.textContent) || 1;
  const editorLanguage = language === 'pawn' ? 'pawn' : (['c', 'cpp', 'c++'].includes(language) ? 'cpp' : undefined);
  const extensions = editorLanguage ? await codeHighlighting(editorLanguage) : [shikiDecorations(lines, elements)];
  const host = document.createElement('div');
  host.className = 'markdown-code-editor not-content';
  pre.after(host);
  try {
    createCodeViewer(host, lines.join('\n'), language === 'text' ? 'Code block' : `${language} code block`,
      extensions, lineNumbers({ formatNumber: line => String(firstLine + line - 1) }));
    pre.classList.add('markdown-code-static');
    pre.hidden = true;
  } catch (error) {
    host.remove();
    throw error;
  }
}
