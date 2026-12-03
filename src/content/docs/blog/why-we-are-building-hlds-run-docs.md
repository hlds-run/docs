---
title: Why we’re building HLDS.run Docs
description: An open, portable GoldSrc knowledge base that anyone can read, improve, and keep alive.
date: 2026-12-03
authors: hlds-run
tags: [Documentation, Open source, Community]
excerpt: GoldSrc knowledge shouldn’t depend on one website or team. Here’s why the docs are open, how to host a copy, and how to use them with an AI assistant.
---

The answer to a GoldSrc question can be in three places at once. A forum thread tells you why a fix worked, a header tells you what the function takes, and a plugin shows what it looks like in use. All three are useful. The hard part is finding them and telling which version the answer applies to.

That is why we’re building HLDS.run Docs. The goal isn’t to replace the forums, upstream projects, or people who wrote the original guides. It’s to give readers a clear starting point and a route back to the original evidence.

## Open means you can take it with you

Earlier API reference sites and community guides made this information easier to read. They’re still valuable, but a public page isn’t the same thing as a project you can rebuild. If all you have is the hosted reference, you can’t necessarily see how it was generated, correct an entry, or publish a complete copy when the original site goes away.

This time the [documentation repository](https://github.com/hlds-run/docs) is public. It includes the articles, examples, site code, and generator. The API reference is built from pinned SDK revisions, so a reader can check a signature against the version it documents. The project is released under the [MIT license](https://github.com/hlds-run/docs/blob/main/LICENSE). Keep its notices when redistributing it, and respect the separate licenses of the [upstream SDKs](https://github.com/hlds-run/docs/tree/main/sdk).

The public site is hosted for free on [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). You don’t need our GitHub organization, our domain, or our forum to run your own copy. Fork or clone the full repository, fetch the SDK submodules, and follow the [build instructions](https://github.com/hlds-run/docs#get-started). Set `site` and `base` in [the Astro configuration](https://github.com/hlds-run/docs/blob/main/astro.config.mjs) for your address, such as a custom domain or a subdirectory. Then run `npm run build` and publish `dist/` on GitHub Pages or any static host. The articles and reference don’t need a database or a running forum.

## Give an AI assistant the relevant docs

You don’t have to paste a rendered web page and hope an assistant picks the right parts out of the menus. The site publishes the same documentation as Markdown, with headings, code examples, and source links intact.

- [`llms.txt`](../../llms.txt) is the map. Start here when you’re not sure which page covers your question.
- [`llms-full.txt`](../../llms-full.txt) is the combined Markdown corpus. It’s useful for building a local search index or answering questions that span several areas. It’s usually more text than you need for a single question.
- On a page, open **Page actions** and choose **View as Markdown** or **Copy page**. Use this when you already know which tutorial or API entry the model needs.

For example, if you’re asking about an AMX Mod X callback, share the relevant page as Markdown, tell the assistant which AMX Mod X version you use, and ask it to cite the matching reference. That gives it a better starting point than a function name alone. It can still make mistakes: check the linked SDK and compile the result. See the [AI-assisted plugin workflow](../../concepts/amxx-ai-assisted-workflow/) for a practical example.

## What goes where

Start with the [tutorials](../../tutorials/) if you’re building something for the first time and want a result you can compare with yours. Use the [guides](../../guides/) when you already have a specific task, the [concepts](../../concepts/) when you want to understand the behavior behind it, and the [API reference](../../reference/) when you need the exact interface.

The blog is for a different kind of question: why we built something, how the tools evolved, or what we learned while checking an example. If a post points to a practical recipe, the recipe stays in the docs. You shouldn’t have to read old announcements to learn how to write a plugin.

## Where to start

If this is your first Pawn plugin, start by [setting up the simplest possible workflow](../../tutorials/amxx-before-your-first-plugin/). If the names AMX Mod X, Metamod, and ReHLDS are already blurring together, start with [the GoldSrc server layers](../../concepts/goldsrc-server-plugin-layers/).

## Keep the knowledge, even if the project changes

HLDS.run is where this effort started. It doesn’t have to be where it ends. If the project changes its name, gets new maintainers, or shuts down, a copy can still help a newcomer compile a first plugin or an experienced maintainer verify what an API does. No host is permanent. A repository that others can copy, build, and keep improving gives the knowledge a better chance of outlasting this one.

We’d rather improve a shared knowledge base than leave the same answer scattered across a dozen threads. If a fix sent you digging through old posts, [open an issue](https://github.com/hlds-run/docs/issues) with the version and the original source, or [send a correction](https://github.com/hlds-run/docs/blob/main/CONTRIBUTING.md). Even one verified example makes the next person’s search easier.

You don’t need to know the fix to help. In the [issue chooser](https://github.com/hlds-run/docs/issues/new/choose), pick **Documentation correction** for an unclear step, broken link, or inaccurate API entry. If you already have a fix, our [contributor guide](https://github.com/hlds-run/docs/blob/main/CONTRIBUTING.md#choose-how-to-contribute) shows how to send a pull request and tell reviewers what you checked.

**A question in the comments is a contribution, too.** If a step is confusing, an example does not match what you see, or an answer is missing, ask in the discussion under the article. Those questions show us what to clarify, which examples to add, and when a topic needs a page of its own. You don’t need to edit a file or open a pull request to make the docs better.
