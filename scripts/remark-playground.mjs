import { visit } from 'unist-util-visit';
import { DEFAULT_COMPILER } from '../public/playground-runtime/registry.mjs';
import { encodeWorkspace } from '../src/lib/playground-share.mjs';

// Start a named, standalone Pawn fence with the bare `playground` flag.
// Keep the displayed block as the only source of truth for the browser example.
const playgroundFence = /^playground(?:\s+|$)/;
const pawnFilename = /(?:^|\s)title="([a-z0-9_][a-z0-9_.-]*\.sma)"(?:\s|$)/i;
const includePackage = /^([a-z0-9][a-z0-9-]{0,40})@([a-z0-9][a-z0-9.+_-]{0,79})$/i;

function takeIncludePackages(meta, location) {
  const match = /(?:^|\s)include-packages="([^"]*)"(?=\s|$)/.exec(meta);
  if (!match) {
    if (/(?:^|\s)include-packages(?:=|\s|$)/.test(meta)) throw new Error(`${location}: invalid include-packages metadata.`);
    return { meta, options: {} };
  }
  const cleanMeta = [meta.slice(0, match.index), meta.slice(match.index + match[0].length)].join(' ').trim();
  const pins = match[1].trim().split(/\s+/).map(item => includePackage.exec(item));
  if (/(?:^|\s)include-packages(?:=|\s|$)/.test(cleanMeta) || pins.length > 24 ||
    pins.some(pin => !pin || pin[1] !== pin[1].toLowerCase()) ||
    new Set(pins.map(pin => pin?.[1])).size !== pins.length) {
    throw new Error(`${location}: include-packages needs distinct id@version pins.`);
  }
  return { meta: cleanMeta, options: { includePackages: pins.map(([, id, version]) => ({ id, version })) } };
}


export function workspaceMeta(base, fragment) {
  return `playground-workspace="${base.replace(/\/$/, '')}/tools/pawn-playground/${fragment}"`;
}

export default function remarkPlayground({ base = '/' } = {}) {
  return async function addPlaygroundLinks(tree, file) {
    const examples = [];
    visit(tree, 'code', node => {
      if (!playgroundFence.test(node.meta ?? '')) return;
      const location = `${file.path ?? 'Markdown'}:${node.position?.start.line ?? '?'}`;
      const { meta, options } = takeIncludePackages(node.meta.replace(playgroundFence, ''), location);
      if (node.lang !== 'pawn' || !pawnFilename.test(meta)) {
        throw new Error(`${location}: playground needs a complete Pawn fence with a .sma filename.`);
      }
      examples.push({ node, meta, options });
    });

    await Promise.all(examples.map(async ({ node, meta, options }) => {
      const fragment = await encodeWorkspace({
        compiler: DEFAULT_COMPILER,
        files: [{ name: 'plugin.sma', source: node.value + '\n' }],
        options,
      });
      // Keep filenames, highlights and line notes for Expressive Code.
      node.meta = `${meta} ${workspaceMeta(base, fragment)}`;
    }));
  };
}

function element(tagName, properties = {}, children = []) {
  return { type: 'element', tagName, properties, children };
}

/** @returns {import('@expressive-code/core').ExpressiveCodePlugin} */
export function playgroundCodeAction() {
  const hasClass = (node, name) => node?.type === 'element' && node.properties.className?.includes(name);
  return {
    name: 'Playground code action',
    hooks: {
      postprocessRenderedBlockGroup({ renderedGroupContents }) {
        for (const { codeBlock, renderedBlockAst: frame } of renderedGroupContents) {
          const href = codeBlock.metaOptions.getString('playground-workspace');
          if (href === undefined) continue;
          if (!/^\/(?:[\w.-]+\/)*tools\/pawn-playground\/#workspace=\d+\.[\w-]+$/.test(href)) {
            throw new Error('Invalid Playground workspace URL.');
          }
          const header = frame.children.find(node => hasClass(node, 'header'));
          if (!header || !hasClass(frame, 'has-title')) {
            throw new Error('Playground code actions need a named code block.');
          }

          // Reuse the native copy button and its feedback, but put both controls
          // in the title bar so they never cover the code on a narrow screen.
          const index = frame.children.findIndex(node => hasClass(node, 'copy'));
          const toolbar = index >= 0 ? frame.children.splice(index, 1)[0] : element('div');
          toolbar.properties.className = ['copy', 'playground-code-actions'];
          toolbar.children.push(element('a', {
            href,
            className: ['playground-code-action'],
            ariaLabel: 'Open in Playground',
            dataPagefindIgnore: '',
          }, [
            element('svg', {
              ariaHidden: 'true', focusable: 'false', width: 18, height: 18, viewBox: '0 0 24 24',
              fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
            }, [element('path', { d: 'm9 7-5 5 5 5m5-10 6 5-6 5z' })]),
            element('span', { className: ['playground-code-tooltip'], ariaHidden: 'true' }, [
              { type: 'text', value: 'Open in Playground' },
            ]),
          ]));
          header.children.push(toolbar);
          frame.properties.className.push('has-playground-action');
        }
      },
    },
  };
}
