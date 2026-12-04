import { copyFile, readFile, rename } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeAttribute, escapeText } from 'entities';
import * as pagefind from 'pagefind';
import { sourceLineKinds, symbolKinds } from './symbol-kinds.mjs';
import { publishedSourceReleases, sourcePath } from './sdk.mjs';
import { extractRelease } from './extract.mjs';

const sourceSearchDirectory = 'pagefind-source';

function checked(response) {
  if (response.errors.length) throw new Error(response.errors.join('\n'));
  return response;
}

async function installSearchAdapter(dir) {
  const entry = new URL('pagefind/pagefind.js', dir);
  await rename(entry, new URL('pagefind/pagefind-core.js', dir));
  await copyFile(new URL('./pagefind-search.mjs', import.meta.url), entry);
}

function sourceSearchIndex() {
  return {
    name: 'source-search',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const releases = publishedSourceReleases();

        try {
          const { index } = checked(await pagefind.createIndex({ includeCharacters: '_' }));
          const declarations = Object.groupBy(releases.flatMap(release => extractRelease(release, { report() {} })), record =>
            [record.sdk, record.version, record.location.path].join('/'));
          let count = 0;
          for (const release of releases) {
            const { sdk, version, sources, language } = release;
            for (const path of sources) {
              const source = await readFile(sourcePath(release, path), 'utf8');
              const kinds = sourceLineKinds(source, language, release.parser);
              const names = new Map();
              for (const record of declarations[[sdk, version, path].join('/')] ?? []) {
                kinds[record.location.line - 1] = record.kind;
                const name = record.name.split('::').at(-1);
                if (/^[a-z_]\w*$/i.test(name)) names.set(record.location.line, name);
              }
              const title = `${basename(path)} · ${release.title}`;
              const route = ['source', sdk, basename(path, extname(path))].map(encodeURIComponent).join('/');
              const lines = [];
              for (const [offset, line] of source.split(/\r\n?|\n/).entries()) {
                if (!line.trim()) continue;
                const number = offset + 1;
                const kind = symbolKinds[kinds[offset]];
                if (kind) {
                  const name = names.get(number);
                  checked(await index.addCustomRecord({
                    url: `/${route}/#L${number}`,
                    content: line,
                    language: 'en',
                    meta: { title: `${title} · Line ${number} · ${kind.label}${name ? ` · ${name}` : ''}` },
                    filters: {
                      kind: [kind.label], scope: ['source-line'], area: ['api'], sdk: [sdk], file: [path],
                      ...(name && { symbol: [name.toLowerCase()] }),
                    },
                  }));
                } else {
                  lines.push(`<div id="L${number}" data-pagefind-title="Line ${number}">${escapeText(line)}</div>`);
                }
              }
              checked(await index.addHTMLFile({
                url: `/${route}/`,
                content: `<html lang="en"><head><title>${escapeText(title)}</title></head><body data-pagefind-body data-sdk="${escapeAttribute(sdk)}" data-file="${escapeAttribute(path)}" data-pagefind-filter="sdk[data-sdk], file[data-file], scope:source-file"><span data-pagefind-filter="area:api" hidden></span>${lines.join('\n')}</body></html>`,
              }));
              count++;
            }
          }
          const outputPath = fileURLToPath(new URL(`${sourceSearchDirectory}/`, dir));
          checked(await index.writeFiles({ outputPath }));
          await installSearchAdapter(dir);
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
          index: { includeCharacters: '_', excludeSelectors: ['.expressive-code .gutter'] },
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
