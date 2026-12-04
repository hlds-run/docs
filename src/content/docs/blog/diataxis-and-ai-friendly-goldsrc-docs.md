---
title: "GoldSrc docs for what you’re trying to do"
description: How Diátaxis helps GoldSrc developers learn, solve problems, and check answers, with or without an AI assistant.
date: 2026-12-04
authors: hlds-run
tags: [Documentation, GoldSrc, AMX Mod X, AI]
excerpt: A first plugin, a stubborn configuration bug, and an answer from an AI assistant all call for different ways into the same docs.
---

Setting up your first Pawn plugin and diagnosing a setting that changes after a map load are different jobs. A beginner needs a working example and a way to tell whether it worked. A maintainer may already know the API and just need to find out which configuration runs last. We built HLDS.run Docs for both readers.

## Four ways into the same topic

[Daniele Procida’s Diátaxis](https://diataxis.fr/) organizes documentation around what the reader is trying to do. Take one ordinary GoldSrc task: making a plugin respond to a server setting.

| What you need | Where to go |
| --- | --- |
| **Learn by doing.** Make a small plugin and see it respond when you change a setting. | [Tutorial: Watch a setting](../../tutorials/amxx-watch-a-setting/) |
| **Fix something specific.** Your plugin reads the default before the server applies its configuration. | [Guide: Read cvars after configs execute](../../guides/amxx-read-cvars-after-configs/) |
| **Understand why.** You want to know when to read a setting explicitly and when to bind it to a variable. | [Concept: Reading and binding cvars](../../concepts/amxx-cvar-reading-and-binding/) |
| **Check an exact detail.** You need the native’s signature and what the bound variable is for. | [API reference: `bind_pcvar_num`](../../reference/amxx/amxmodx/bind_pcvar_num/) |

These aren’t four grades of developer. The same person might use the API reference to check a native they use every day, then follow a tutorial on a part of GoldSrc they’ve never touched. A practical guide gets you past today’s problem; a concept helps you recognize the same pattern in a different plugin.

## You can start by asking an AI assistant

Many of us now start with a question to an assistant rather than a list of search results. That’s a valid way to learn. We want the assistant to have the same material a reader can inspect, not a vague summary of it or a wall of navigation links.

- If you know the page, use **Page actions → View as Markdown** or **Copy page**. Share that page, your AMX Mod X version, and the behavior you expect.
- If you don’t know where to start, use [`llms.txt`](../../llms.txt) to find relevant pages. The [full Markdown collection](../../llms-full.txt) is available if you’re building a local index or researching several topics at once.

For example, ask: “My AMX Mod X plugin reads the default value before the map config runs. Using these docs, tell me where to read it instead and link to the callback you recommend.” Then open that link, check the version against your includes, and compile and test the change. Our [AI-assisted plugin workflow](../../concepts/amxx-ai-assisted-workflow/) shows those checks on a real task.

You don’t have to choose between reading the docs and asking a model. Start wherever you like. A useful answer should still give you a page, a source, or a test you can check yourself.
