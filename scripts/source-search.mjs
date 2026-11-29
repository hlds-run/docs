import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeText } from 'entities';
import * as pagefind from 'pagefind';

const sourceSearchDirectory = 'pagefind-source';

function checked(response) {
  if (response.errors.length) throw new Error(response.errors.join('\n'));
  return response;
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
          let count = 0;
          for (const relative of manifests) {
            const manifest = new URL(relative, sdkRoot);
            const { sdk, version, sources } = JSON.parse(await readFile(manifest, 'utf8'));
            for (const path of sources) {
              const source = await readFile(new URL(path, manifest), 'utf8');
              const lines = source.split(/\r\n?|\n/).map((line, offset) => {
                const number = offset + 1;
                return line.trim() ? `<div id="L${number}" data-pagefind-title="Line ${number}">${escapeText(line)}</div>` : '';
              });
              const title = escapeText(`${basename(path)} · ${sdk} ${version}`);
              const route = ['source', sdk, version, ...path.split('/')].map(encodeURIComponent).join('/');
              checked(await index.addHTMLFile({
                url: `/${route}/`,
                content: `<html lang="en"><head><title>${title}</title></head><body data-pagefind-body>${lines.join('\n')}</body></html>`,
              }));
              count++;
            }
          }
          const outputPath = fileURLToPath(new URL(`${sourceSearchDirectory}/`, dir));
          checked(await index.writeFiles({ outputPath }));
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
        updateConfig({ pagefind: { mergeIndex: [{
          bundlePath: `${base.replace(/\/$/, '')}/${sourceSearchDirectory}/`,
          baseUrl: base,
          indexWeight: 0.5,
        }] } });
        addIntegration(sourceSearchIndex());
      },
    },
  };
}
