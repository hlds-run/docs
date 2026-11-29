import { globSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeText } from 'entities';
import * as pagefind from 'pagefind';
import { sourceLineKinds, symbolKinds } from './symbol-kinds.mjs';
import { extract as extractAmxx } from './amxx.mjs';

const sourceSearchDirectory = 'pagefind-source';

function checked(response) {
  if (response.errors.length) throw new Error(response.errors.join('\n'));
  return response;
}

async function enableKindUnions(dir) {
  const entry = new URL('pagefind/pagefind.js', dir);
  await rename(entry, new URL('pagefind/pagefind-core.js', dir));
  // The default UI passes checked values as an array, which Pagefind treats as AND.
  await writeFile(entry, `import * as pagefind from './pagefind-core.js';
export * from './pagefind-core.js';

const basePath = new URL('.', import.meta.url).href;
export const options = (config = {}) => pagefind.options({ basePath, ...config });
await options();

function searchOptions(options) {
  const { kind, ...filters } = options?.filters ?? {};
  if (!Array.isArray(kind) || kind.length < 2) return options;
  return { ...options, filters: { all: [filters, { any: kind.map(value => ({ kind: value })) }] } };
}

export async function search(term, options) {
  const result = await pagefind.search(term, searchOptions(options));
  if (result.totalFilters?.kind) result.filters = { ...result.filters, kind: result.totalFilters.kind };
  return result;
}

export const preload = (term, options) => pagefind.preload(term, searchOptions(options));
`);
}

function sourceSearchIndex() {
  return {
    name: 'source-search',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const sdkRoot = new URL('../sdk/', import.meta.url);
        const manifests = globSync('*/*/manifest.json', { cwd: fileURLToPath(sdkRoot) }).sort();

        try {
          const { index } = checked(await pagefind.createIndex({ includeCharacters: '_' }));
          const amxxDeclarations = Object.groupBy(extractAmxx(), record => record.version + '/' + record.location.path);
          let count = 0;
          for (const relative of manifests) {
            const manifest = new URL(relative, sdkRoot);
            const { sdk, version, sources } = JSON.parse(await readFile(manifest, 'utf8'));
            for (const path of sources) {
              const source = await readFile(new URL(path, manifest), 'utf8');
              const kinds = sourceLineKinds(source, sdk);
              if (sdk === 'amxx') {
                for (const record of amxxDeclarations[version + '/' + path] ?? []) {
                  kinds[record.location.line - 1] = record.kind;
                }
              }
              const title = `${basename(path)} · ${sdk} ${version}`;
              const route = ['source', sdk, version, ...path.split('/')].map(encodeURIComponent).join('/');
              const lines = [];
              for (const [offset, line] of source.split(/\r\n?|\n/).entries()) {
                if (!line.trim()) continue;
                const number = offset + 1;
                const kind = symbolKinds[kinds[offset]];
                if (kind) {
                  checked(await index.addCustomRecord({
                    url: `/${route}/#L${number}`,
                    content: line,
                    language: 'en',
                    meta: { title: `${title} · Line ${number} · ${kind.label}` },
                    filters: { kind: [kind.label] },
                  }));
                } else {
                  lines.push(`<div id="L${number}" data-pagefind-title="Line ${number}">${escapeText(line)}</div>`);
                }
              }
              checked(await index.addHTMLFile({
                url: `/${route}/`,
                content: `<html lang="en"><head><title>${escapeText(title)}</title></head><body data-pagefind-body>${lines.join('\n')}</body></html>`,
              }));
              count++;
            }
          }
          const outputPath = fileURLToPath(new URL(`${sourceSearchDirectory}/`, dir));
          checked(await index.writeFiles({ outputPath }));
          await enableKindUnions(dir);
          logger.info(`Indexed ${count} pinned source files.`);
        } finally {
          await pagefind.close();
        }
      },
    },
  };
}

/** @returns {import('@astrojs/starlight/types').StarlightPlugin} */
export default function sourceSearch() {
  return {
    name: 'source-search',
    hooks: {
      'config:setup': ({ astroConfig, updateConfig, addIntegration }) => {
        const base = astroConfig.base;
        updateConfig({ pagefind: {
          index: { excludeSelectors: ['.expressive-code .gutter'] },
          mergeIndex: [{
            bundlePath: `${base.replace(/\/$/, '')}/${sourceSearchDirectory}/`,
            baseUrl: base,
            indexWeight: 0.5,
          }],
        } });
        addIntegration(sourceSearchIndex());
      },
    },
  };
}
