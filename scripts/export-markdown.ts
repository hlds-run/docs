import mdxServer from '@astrojs/mdx/server.js';
import type { APIContext } from 'astro';
import { experimental_AstroContainer } from 'astro/container';
import { render, type CollectionEntry } from 'astro:content';
import type { Root } from 'hast';
import { matches, select, selectAll } from 'hast-util-select';
import { toString } from 'hast-util-to-string';
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { remove } from 'unist-util-remove';

const container = await experimental_AstroContainer.create({
  renderers: [{ name: 'astro:jsx', ssr: mdxServer }],
});

function prepareMarkdown(pageUrl: URL) {
  return (tree: Root) => {
    for (const block of selectAll('.expressive-code', tree)) {
      const pre = select('pre[data-language]', block);
      const code = pre && select('code', pre);
      if (!pre || !code) continue;

      // Expressive Code renders its line numbers and source as siblings.
      const lines = selectAll('.ec-line > .code', code);
      if (lines.length) {
        const source = lines.map((line) => toString(line).replace(/\n$/, '')).join('\n');
        code.children = [{ type: 'text', value: source }];
      }
      code.properties.className = [`language-${pre.properties.dataLanguage}`];
      remove(block, (node) => matches('.sr-only, .copy', node));
    }

    for (const pre of selectAll('pre.mermaid', tree)) {
      pre.children = [{
        type: 'element',
        tagName: 'code',
        properties: { className: ['language-mermaid'] },
        children: [{ type: 'text', value: toString(pre) }],
      }];
    }

    for (const aside of selectAll('aside.starlight-aside', tree)) {
      aside.tagName = 'blockquote';
    }
    remove(tree, (node) => node.type === 'comment' || matches('a.sl-anchor-link, [data-pagefind-filter]', node));

    // Links in the combined export still need to resolve from their original pages.
    for (const link of selectAll('a[href]', tree)) {
      link.properties.href = new URL(String(link.properties.href), pageUrl).href;
    }
    for (const image of selectAll('img[src]', tree)) {
      image.properties.src = new URL(String(image.properties.src), pageUrl).href;
    }
  };
}

export default async function exportMarkdown(entry: CollectionEntry<'docs'>, context: APIContext) {
  const { Content } = await render(entry);
  const html = await container.renderToString(Content, context);
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const path = entry.id === 'index' ? `${base}/` : `${base}/${entry.id}/`;
  const pageUrl = new URL(path, context.site ?? context.url);

  const markdown = await unified()
    .use(rehypeParse, { fragment: true })
    .use(prepareMarkdown, pageUrl)
    .use(rehypeRemark)
    .use(remarkGfm)
    .use(remarkStringify)
    .process(html);
  return String(markdown);
}
