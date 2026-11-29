// @ts-check
import { defineConfig } from 'astro/config';
import socialCards from './scripts/social-cards.mjs';
import sourceSearch from './scripts/source-search.mjs';
import vue from '@astrojs/vue';
import pawn from './syntax/pawn.json' with { type: 'json' };
import starlight from '@astrojs/starlight';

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
			},
			plugins: [sourceSearch()],
			expressiveCode: { shiki: { langs: [pawn] } },
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/hlds-run/docs' }],
			sidebar: [
				{ label: 'Guides', items: [{ slug: 'guides' }, { autogenerate: { directory: 'guides' } }] },
				{ label: 'API Reference', items: [{ slug: 'reference' }, { autogenerate: { directory: 'reference' } }] },
			],
		}),
	],
});
