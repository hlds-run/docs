---
title: Tutorials
description: Learn GoldSrc plugin development by building and running small projects.
---

Work through an example on a private test server. Start with a first plugin for your SDK, then follow the AMX Mod X path in order.

Lessons link directly to the API they use. The [first preparation lesson](./amxx-before-your-first-plugin/#try-the-documentation-search) also shows how to find a reference yourself when you come across an unfamiliar name.

## AMX Mod X

[Follow the AMX Mod X scripting course](./amxx-scripting-course/) for a single project from Hello World to a saved counter, local HTTP, UDP and SQLite.

1. [Get ready to write your first AMX Mod X plugin](./amxx-before-your-first-plugin/)
2. [Your first AMX Mod X plugin](./amxx-first-plugin/)
3. [Learn Pawn language basics with a console report](./amxx-pawn-language-basics/)
4. [Build a greeting command with one argument](./amxx-command-arguments/)
5. [Build your AMX Mod X plugin in VS Code](./amxx-vscode-workflow/) (optional editor setup)
6. [Count a game event on a test server](./amxx-count-death-messages/)
7. [Make a server setting report its changes](./amxx-watch-a-setting/)
8. [Make your first engine and Game DLL calls from Pawn](./amxx-first-engine-and-game-dll-calls/).

Optional next exercises: [Observe client entry with Fakemeta](./amxx-first-fakemeta-forward/) and [Observe a player spawn with HamSandwich](./amxx-first-ham-spawn-hook/). Both hooks are read-only. For a different event source, [observe a round-start log event](./amxx-first-round-log-event/).

Want to check a short Pawn example before installing anything? [Try the Spider web compiler](../guides/amxx-spider-online-compiler/).

[Build one Pawn plugin with AMXXPack](./amxxpack-first-build/) to try a project-local CLI and a shared include.

## Metamod

1. [Set up a lab for GoldSrc Metamod C++](./metamod-cpp-setup/) and check the target binary.
2. [Your first Metamod plugin](./metamod-first-plugin/), from the stub to a running row.

For the different loader and module choices, read [Choose the native or scripting layer](../concepts/metamod-sdk-and-module-choices/).

If you already have a project and need to solve a specific problem, use [Guides](../guides/). For the underlying models, see [Concepts](../concepts/).

## GoldSrc coordinates

- [Build your first view vectors in AMX Mod X](./amxx-first-view-vectors/) and calculate a point in front of a player.
