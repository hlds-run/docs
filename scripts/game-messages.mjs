import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Parser from 'tree-sitter';
import cpp from 'tree-sitter-cpp';
import { sdkReleases, upstreamSource } from './sdk.mjs';

const games = {
  regamedll: { name: 'Counter-Strike 1.6 (ReGameDLL_CS)', roots: ['regamedll/dlls', 'regamedll/game_shared'] },
  hlsdk: { name: 'Half-Life (Valve HLSDK)', roots: ['dlls', 'game_shared'] },
};
const wireTypes = new Set(['BYTE', 'CHAR', 'SHORT', 'LONG', 'ANGLE', 'COORD', 'STRING', 'ENTITY']);
const guarded = /^(?:preproc_|if_statement$|else_clause$|switch_statement$|case_statement$|for_statement$|for_range_loop$|while_statement$|do_statement$)/;
const directName = /^[A-Za-z_]\w*$/;
const byName = (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
const line = node => node.startPosition.row + 1;
const location = (path, node) => ({ path, line: line(node), endLine: node.endPosition.row + 1 });
const operator = node => node?.childForFieldName('function')?.text;
const args = node => node.childForFieldName('arguments')?.namedChildren.filter(child => child.type !== 'comment') ?? [];
const block = node => node.parent?.parent;
const frame = node => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'function_definition' || parent.type === 'lambda_expression') return parent.id;
  }
};
const nestedCall = node => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'call_expression') return true;
    if (parent.type === 'function_definition' || parent.type === 'lambda_expression') return false;
  }
  return false;
};
const parser = new Parser();
parser.setLanguage(cpp);
const cache = new Map();

export function extractGameMessages(inputs) {
  const sources = [...inputs].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([path, text]) => ({
      path,
      calls: parser.parse(text, null, { bufferSize: text.length * 2 + 1024 }).rootNode
        .descendantsOfType('call_expression'),
    }));
  const messages = new Map();
  const namesBySymbol = new Map();
  const diagnostics = [];

  for (const { path, calls } of sources) {
    for (const call of calls) {
      if (operator(call) !== 'REG_USER_MSG') continue;
      const [nameNode, sizeNode] = args(call);
      const name = /^"([A-Za-z0-9_]+)"$/.exec(nameNode?.text ?? '')?.[1];
      if (!name || !sizeNode) {
        diagnostics.push({ ...location(path, call), reason: 'Unresolved registration arguments' });
        continue;
      }
      const expression = sizeNode.text.replace(/\s+/g, ' ').trim();
      const bytes = /^-?\d+$/.test(expression) ? Number(expression) : null;
      const parent = call.parent;
      const symbol = parent?.type === 'assignment_expression' && parent.childForFieldName('right')?.id === call.id
        ? parent.childForFieldName('left')?.text : undefined;
      const record = messages.get(name) ?? { name, registrations: [], sends: [] };
      record.registrations.push({ bytes, expression, ...location(path, call) });
      messages.set(name, record);
      if (symbol && directName.test(symbol)) {
        const names = namesBySymbol.get(symbol) ?? new Set();
        names.add(name);
        namesBySymbol.set(symbol, names);
      }
    }
  }

  for (const { path, calls } of sources) {
    let candidate;
    for (const call of calls) {
      if (nestedCall(call)) continue;
      const op = operator(call);
      if (op === 'MESSAGE_BEGIN') {
        if (candidate) diagnostics.push({ ...candidate.source, reason: 'Send without a matching end' });
        candidate = undefined;
        const [destination, message] = args(call);
        const names = namesBySymbol.get(message?.text);
        if (!names || names.size !== 1) continue;
        candidate = { name: [...names][0], destination: destination?.text ?? '?', source: location(path, call),
          block: block(call)?.id, frame: frame(call), fields: [], uncertain: false };
        continue;
      }
      if (!candidate) continue;
      if (frame(call) !== candidate.frame) {
        diagnostics.push({ ...candidate.source, reason: 'Send crosses a function boundary' });
        candidate = undefined;
        continue;
      }
      if (op === 'MESSAGE_END') {
        const { name, destination, fields, source, uncertain } = candidate;
        const complex = uncertain || candidate.block !== block(call)?.id;
        messages.get(name).sends.push({ destination, fields, complex, ...source, endLine: call.endPosition.row + 1 });
        candidate = undefined;
        continue;
      }
      const kind = /^WRITE_(\w+)$/.exec(op ?? '')?.[1];
      if (kind && wireTypes.has(kind)) {
        let conditional = false;
        for (let parent = call.parent; parent && parent.id !== candidate.block; parent = parent.parent) {
          if (guarded.test(parent.type)) conditional = true;
        }
        candidate.fields.push({ type: kind.toLowerCase(), conditional, line: line(call) });
      } else {
        candidate.uncertain = true;
      }
    }
    if (candidate) diagnostics.push({ ...candidate.source, reason: 'Send without a matching end' });
  }

  return { messages: [...messages.values()].sort(byName), diagnostics };
}

export function gameMessageCatalogs() {
  const releases = sdkReleases();
  return Object.entries(games).map(([sdk, { name, roots }]) => {
    const release = releases.find(release => release.sdk === sdk);
    if (!release) throw new Error('Missing SDK for the game message catalog: ' + sdk);
    if (cache.has(release.revision)) return cache.get(release.revision);
    const cwd = fileURLToPath(new URL('../sdk/' + sdk + '/' + release.version + '/upstream/', import.meta.url));
    const git = (...arguments_) => execFileSync('git', arguments_, { cwd, encoding: 'utf8' });
    // Read immutable blobs, not a contributor's working-tree changes.
    const tree = git('ls-tree', '-r', '-z', '--name-only', release.revision, '--', ...roots)
      .split('\0').filter(path => /\.(?:cpp|cc|c)$/.test(path));
    const sources = tree.flatMap(path => {
      const text = git('show', release.revision + ':' + path);
      return /\b(?:REG_USER_MSG|MESSAGE_BEGIN)\s*\(/.test(text) ? [[path, text]] : [];
    });
    const data = extractGameMessages(sources);
    if (!data.messages.length) throw new Error('No message registrations extracted for ' + sdk);
    const sourceLink = source => upstreamSource(release, source.path,
      '#L' + source.line + (source.endLine === source.line ? '' : '-L' + source.endLine));
    const result = { sdk, name, revision: release.revision, version: release.version,
      repository: release.repository, sourceLink, ...data };
    cache.set(release.revision, result);
    return result;
  });
}

export function gameMessagesIntegration() {
  const virtual = 'virtual:game-message-catalogs';
  const resolved = '\0' + virtual;
  return {
    name: 'game-message-catalog',
    hooks: {
      'astro:config:setup'({ updateConfig }) {
        updateConfig({ vite: { plugins: [{
          name: 'game-message-catalog',
          resolveId: id => id === virtual ? resolved : undefined,
          load(id) {
            if (id !== resolved) return;
            const data = gameMessageCatalogs().map(({ sourceLink, ...catalog }) => ({
              ...catalog,
              messages: catalog.messages.map(({ registrations, sends, ...message }) => ({
                ...message,
                registrations: registrations.map(source => ({ ...source, url: sourceLink(source) })),
                sends: sends.map(source => ({ ...source, url: sourceLink(source) })),
              })),
              diagnostics: catalog.diagnostics.map(source => ({ ...source, url: sourceLink(source) })),
            }));
            return 'export default ' + JSON.stringify(data);
          },
        }] } });
      },
    },
  };
}
