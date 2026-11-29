// @ts-check
import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';
import pawn from './syntax/pawn.json' with { type: 'json' };
import starlight from '@astrojs/starlight';

// https://astro.build/config
export default defineConfig({
	site: 'https://hlds-run.github.io',
	base: '/docs',
	integrations: [
		vue(),
		starlight({
			title: 'HLDS.run Docs',
			expressiveCode: { shiki: { langs: [pawn] } },
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/hlds-run/docs' }],
			sidebar: [
				{ label: 'Guides', items: [{ slug: 'guides' }] },
				{ label: 'API Reference', items: [{ slug: 'reference' }, { label: 'AMX Mod X 1.9.0.5303', items: [{ autogenerate: { directory: 'reference/amxx/1.9.0.5303' } }] }] },
			],
		}),
	],
});
