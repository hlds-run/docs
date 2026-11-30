// @ts-check
import { defineConfig } from 'astro/config';
import socialCards from './scripts/social-cards.mjs';
import sourceSearch from './scripts/source-search.mjs';
import vue from '@astrojs/vue';
import pawn from './syntax/pawn.json' with { type: 'json' };
import { pluginLineNumbers } from '@expressive-code/plugin-line-numbers';
import starlight from '@astrojs/starlight';
import starlightViewModes from 'starlight-view-modes';

// https://astro.build/config
export default defineConfig({
	site: 'https://hlds-run.github.io',
	base: '/docs',
	integrations: [socialCards(),
		vue(),
		starlight({
			title: 'HLDS.run Docs',
			logo: { src: './src/assets/hlds-mark.png' },
			favicon: '/favicon.png',
			customCss: ['./src/styles/brand.css'],
			components: {
				Footer: './src/components/Footer.astro',
				MarkdownContent: './src/components/MarkdownContent.astro',
				Search: './src/components/Search.astro',
				Sidebar: './src/components/Sidebar.astro',
			},
			plugins: [sourceSearch(), starlightViewModes()],
			routeMiddleware: './src/reference-sidebar.ts',
			expressiveCode: {
				plugins: [pluginLineNumbers()],
				shiki: { langs: [pawn] },
				styleOverrides: {
					borderRadius: 'calc(0.5rem - 1px)',
					codeFontFamily: 'var(--__sl-font-mono)',
					codeFontSize: '0.875rem',
					codeLineHeight: '1.5',
					codePaddingBlock: '0.5rem',
					codePaddingInline: '0.75rem',
				},
			},
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/hlds-run/docs' }],
			sidebar: [
				{ label: 'Guides', items: [{ slug: 'guides' }, { autogenerate: { directory: 'guides' } }] },
				{ label: 'API Reference', items: [{ slug: 'reference' }, { autogenerate: { directory: 'reference' } }] },
			],
		}),
	],
});
