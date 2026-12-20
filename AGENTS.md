# Working on HLDS.run Docs

## Issue workflow

Read the issue, its dependencies, and the affected source before editing. Use the [roadmap](https://github.com/hlds-run/docs/issues/3) to check how the task fits into the project. Keep each pull request small and focused on one issue's acceptance criteria. Leave unrelated refactors and later milestones for separate changes.

Write repository content, branch names, commit messages, and the titles and descriptions of GitHub issues and pull requests in English. Follow the [contribution guidelines](CONTRIBUTING.md) for commit messages. Before submitting, run `npm run build` locally and any existing checks relevant to the change. Report the commands, results, and any checks you could not run. Use `Closes #<number>` in the PR once the acceptance criteria are met.

## Writing documentation

For documentation work, use the [Diátaxis documentation skill](.agents/skills/diataxis-docs/SKILL.md). If your agent does not discover repository skills automatically, open that file directly.

## Site architecture

Render guides, navigation, and API reference pages as static HTML with Astro and Starlight. Use Vue islands only for widgets that require browser interaction. Respect the configured Astro base path when building page and asset links.

Explain why a code example takes a particular approach: ownership, timing, edge cases, and how to verify the result. Do not annotate obvious syntax line by line. Keep API links where they help readers inspect the relevant contract.

Use Shiki at build time for signatures and code examples. For the planned read-only source viewer, hydrate CodeMirror 6 inside the viewer island. Pass the SDK, version, file path, and optional line to the island. Resolve that key through a registry of lazy Vite `?raw` imports and load only the requested file when the viewer opens. Keep complete source text out of serialized HTML props and the initial JavaScript bundle.

## API sources and content ownership

- Pin each upstream SDK snapshot to an immutable revision. Record its repository URL, SDK version, revision, and license. Preserve the original file path and line for each extracted declaration.
- Derive symbol kinds and signatures from actual pinned declarations. When extraction encounters unsupported or ambiguous syntax, emit a diagnostic with the source location and reason. Leave unverified declarations out of the generated reference.
- Generators own normalized records and generated reference pages. Keep output deterministic and restrict stale-file cleanup to files previously produced by the generator.
- Contributors own guides, editorial metadata, and examples. Keep these inputs outside generated output and merge them by stable symbol identifier during generation. Preserve manual content across rebuilds and correct signature discrepancies at the source or parser.

## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
