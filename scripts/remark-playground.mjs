import { visit } from 'unist-util-visit';
import { DEFAULT_COMPILER } from '../public/playground-runtime/registry.mjs';
import { encodeWorkspace } from '../src/lib/playground-share.mjs';

// Start a named, standalone Pawn fence with the bare `playground` flag.
// Keep the displayed block as the only source of truth for the browser example.
const playgroundFence = /^playground(?:\s+|$)/;
const pawnFilename = /(?:^|\s)title="([a-z0-9_][a-z0-9_.-]*\.sma)"(?:\s|$)/i;

export default function remarkPlayground({ base = '/' } = {}) {
  const route = base.replace(/\/$/, '') + '/tools/pawn-playground/';
  return async function addPlaygroundLinks(tree, file) {
    const examples = [];
    visit(tree, 'code', (node, _index, parent) => {
      if (!parent || !playgroundFence.test(node.meta ?? '')) return;
      const meta = node.meta.replace(playgroundFence, '');
      const title = pawnFilename.exec(meta)?.[1];
      if (node.lang !== 'pawn' || !title) {
        throw new Error(`${file.path ?? 'Markdown'}:${node.position?.start.line ?? '?'}: playground needs a complete Pawn fence with a .sma filename.`);
      }
      examples.push({ node, parent, meta, title });
    });

    for (const { node, parent, meta, title } of examples) {
      const fragment = await encodeWorkspace({
        compiler: DEFAULT_COMPILER,
        files: [{ name: 'plugin.sma', source: node.value + '\n' }],
        options: {},
      });
      // Keep filenames, highlights and line notes for Expressive Code.
      node.meta = meta;
      parent.children.splice(parent.children.indexOf(node) + 1, 0, {
        type: 'paragraph',
        children: [{
          type: 'link',
          url: route + fragment,
          data: { hProperties: { ariaLabel: `Open in Playground: ${title}`, dataPagefindIgnore: '' } },
          children: [{ type: 'text', value: 'Open in Playground' }],
        }],
      });
    }
  };
}
