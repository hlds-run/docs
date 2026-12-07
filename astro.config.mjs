// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import socialCards from './scripts/social-cards.mjs';
import { sdkReleases } from './scripts/sdk.mjs';
import sourceSearch from './scripts/source-search.mjs';
import { gameMessagesIntegration } from './scripts/game-messages.mjs';
import pageContributors from './scripts/page-contributors.mjs';
import vue from '@astrojs/vue';
import docsMermaid from './scripts/docs-mermaid.mjs';
import offlineDocs from './scripts/offline-docs.mjs';
import remarkPlayground from './scripts/remark-playground.mjs';
import starlight from '@astrojs/starlight';
import UnoCSS from '@unocss/astro';
import { defineSidebar } from 'starlight-plugin-icons';
import starlightBlog from 'starlight-blog';
import starlightReadingTime from 'starlight-reading-time';
import starlightLlmActions from 'starlight-llm-actions';
import starlightViewModes from 'starlight-view-modes';
import { getRouteSlug, isIndexableRoute } from './src/lib/seo-routes.mjs';
import { docsSections } from './src/lib/docs-sections.mjs';

const base = '/docs';
const sectionIcons = {
	tutorials: 'i-lucide-graduation-cap',
	guides: 'i-lucide-route',
	concepts: 'i-lucide-lightbulb',
};
const projects = [...new Map(sdkReleases().map(release => [release.sdk, release])).values()];
const projectSidebar = project => ({
  label: project.title,
  collapsed: true,
  items: [{ autogenerate: { directory: `reference/${project.sdk}`, collapsed: true } }],
});
const thirdParty = projects.filter(project => project.category === 'third-party').sort((a, b) => b.title.localeCompare(a.title, 'en'));

// https://astro.build/config
export default defineConfig({
	site: 'https://hlds-run.github.io',
	base,
	markdown: { remarkPlugins: [[remarkPlayground, { base }]] },
	experimental: {
		// Render prerendered routes in worker threads instead of one page at a time.
		parallelPrerender: true,
	},
	integrations: [
		UnoCSS({ injectReset: false }),
		docsMermaid(),
		socialCards(),
		gameMessagesIntegration(),
		pageContributors(),
		sitemap({ filter: url => isIndexableRoute(getRouteSlug(new URL(url).pathname, base)) }),
		vue(),
		starlight({
			title: 'HLDS.run Docs',
			logo: {
				light: './src/assets/hlds-wordmark-light-theme.svg',
				dark: './src/assets/hlds-wordmark-dark-theme.svg',
				alt: 'HLDS.run',
			},
			favicon: '/favicon.png',
			lastUpdated: true,
			editLink: { baseUrl: 'https://github.com/hlds-run/docs/edit/main/' },
			customCss: ['./src/styles/brand.css'],
			head: [
				{ tag: 'link', attrs: { rel: 'manifest', href: `${base}/hlds.webmanifest` } },
				{ tag: 'script', attrs: { defer: true, src: `${base}/hlds-offline.js` } },
				{ tag: 'link', attrs: { rel: 'stylesheet', href: `${base}/docs-analytics.css` } },
				{ tag: 'script', attrs: { type: 'module', src: `${base}/docs-analytics.mjs` } },
			],
			components: {
				EditLink: './src/components/EditLink.astro',
				Footer: './src/components/Footer.astro',
				LastUpdated: './src/components/PageHistory.astro',
				Header: './src/components/Header.astro',
				Hero: './src/components/DocsHomeHero.astro',
				MarkdownContent: './src/components/MarkdownContent.astro',
				PageTitle: './src/components/PageTitle.astro',
				Search: './src/components/Search.astro',
				Sidebar: './src/components/Sidebar.astro',
				SiteTitle: './src/components/SiteTitle.astro',
			},
			plugins: [
				sourceSearch(),
				// The blog uses its built-in reading time on both cards and posts.
				starlightBlog({
					navigation: 'none',
					rss: true,
					metrics: { readingTime: true },
					authors: {
						'hlds-run': { name: 'HLDS.run', title: 'Docs team', picture: '/favicon.png', url: 'https://hlds.run/' },
					},
				}),
				starlightReadingTime({
					showUpdated: false,
					outdatedAfterDays: 0,
					ai: false,
					exclude: [
						`${base}/reference`, `${base}/reference/*`,
						`${base}/blog`, `${base}/blog/*`, `${base}/source/*`, `${base}/tools`, `${base}/tools/*`,
						...['tutorials', 'guides', 'concepts'].map(section => `${base}/${section}/*`),
					],
				}),
				// View modes render a full copy of every page. Generating them for the
				// ~2.3k generated API reference pages triples the build and doubles the
				// deployed output, while adding little value to single-declaration pages.
				starlightViewModes({
					zenModeSettings: { exclude: ['reference', 'reference/**'] },
					presentationModeSettings: { exclude: ['reference', 'reference/**'] },
				}),
				starlightLlmActions({
					llmsTxt: {
						description: 'Developer guides and API reference for GoldSrc server plugins and extensions.',
					},
					// Place each export alongside its HTML page.
					markdownUrl: '/{slug}/index.md',
					renderMarkdown: { module: './scripts/export-markdown.ts' },
					linkAlternate: true,
					trigger: 'hover',
					triggerLabel: 'Page actions',
				}),
			],
			routeMiddleware: ['./src/reference-sidebar.ts', './src/docs-seo.ts'],
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/hlds-run/docs' }],
			sidebar: defineSidebar(docsSections.map(({ label, slug }) => ({
				label,
				items: [{ slug, icon: sectionIcons[slug] }, ...(slug === 'reference' ? [
					{ slug: 'reference/pawn-lint', label: 'Pawn Lint rules' },
					{ label: 'Game messages', collapsed: true, items: [
						{ slug: 'reference/game-messages', label: 'Reviewed messages' },
						{ slug: 'reference/game-messages/registry', label: 'Generated registry' },
					] },
					...projects.filter(project => project.category !== 'third-party').map(projectSidebar),
					...(thirdParty.length ? [{ label: 'Third-party AMX Mod X extensions', items: thirdParty.map(projectSidebar) }] : []),
				] : [{ autogenerate: { directory: slug } }])],
			}))),
		}),
		offlineDocs(),
	],
});
