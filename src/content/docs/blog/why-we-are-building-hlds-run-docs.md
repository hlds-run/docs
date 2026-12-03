---
title: Why we’re building HLDS.run Docs
description: A home for GoldSrc knowledge that is still useful, but scattered across source trees, forum posts, and old tutorials.
date: 2026-12-03
excerpt: A lot of GoldSrc knowledge is still useful, but hard to find at the moment you need it. Here’s what belongs in the docs, what belongs in this blog, and where to start.
---

The answer to a GoldSrc question can be in three places at once. A forum thread tells you why a fix worked, a header tells you what the function takes, and a plugin shows what it looks like in use. All three are useful. The hard part is finding them and telling which version the answer applies to.

That is why we’re building HLDS.run Docs. The goal isn’t to replace the forums, upstream projects, or people who wrote the original guides. It’s to give readers a clear starting point and a route back to the original evidence.

## What goes where

Start with the [tutorials](../../tutorials/) if you’re building something for the first time and want a result you can compare with yours. Use the [guides](../../guides/) when you already have a specific task, the [concepts](../../concepts/) when you want to understand the behavior behind it, and the [API reference](../../reference/) when you need the exact interface.

The blog is for a different kind of question: why we built something, how the tools evolved, or what we learned while checking an example. If a post points to a practical recipe, the recipe stays in the docs. You shouldn’t have to read old announcements to learn how to write a plugin.

## Where to start

If this is your first Pawn plugin, start by [setting up the simplest possible workflow](../../tutorials/amxx-before-your-first-plugin/). If the names AMX Mod X, Metamod, and ReHLDS are already blurring together, start with [the GoldSrc server layers](../../concepts/goldsrc-server-plugin-layers/).

What sent you digging through old threads the last time you worked on a GoldSrc server? If the answer ought to be easier to find, [open an issue in the docs repository](https://github.com/hlds-run/docs/issues). A version number or a link to the original discussion is often enough to get started.
