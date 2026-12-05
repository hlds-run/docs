---
title: Choose tools for AMX Mod X development
description: Compare AMXX Pawn editors, build tools, and debuggers using release, adoption, and issue history.
---

Start with **a plain text editor and the AMX Mod X compiler and includes that match your test server**. Once you know that workflow, add [VS Code with a Pawn extension](../../tutorials/amxx-vscode-workflow/) if you want completion and navigation. A project builder and a debugger solve other problems; add them when they become useful.

## Compare editor options

These are documented capabilities, not results from an independent feature or speed benchmark. A listing is not an endorsement, including for commercial or AI-assisted tools. Before relying on one, verify its distribution, data handling and output with a small project you can compile and test independently. Marketplace figures and public GitHub trackers were checked on **December 3, 2026**.

| Tool | Documented capabilities | Version and adoption | When to consider it |
| --- | --- | --- | --- |
| [MrCatOff's AmxModX Language](https://marketplace.visualstudio.com/items?itemName=MrCatOff.amxmodx-language) | Completion, navigation, diagnostics, and one-file compilation via your own compiler. Recognizes AMXXPack include paths. | 1.1.0, July 21, 2026; 47 installs. | Try it when you already use AMXXPack or want explicit control over your compiler. |
| [Faktor's AMXX Pawn All-In](https://marketplace.visualstudio.com/items?itemName=Faktor.amxx-pawn-all-in) | Semantic hover, include-aware analysis, live validation, scoped rename and compiler commands. Its AMXX Builder integration is not AMXXPack. | 1.13.0, July 19, 2026; 466 installs. | Consider it if you want richer editing assistance. Check diagnostics against the compiler. |
| [PawnForge](https://github.com/NiceFeatures/pawnforge-vscode) ([forum announcement](https://forums.alliedmods.net/showthread.php?t=352481)) | KliPPy-derived language tools with include navigation and documented classic and Nova compiler integration. | GitHub 1.5.9, September 23, 2026; 4 stars. Its upstream Marketplace link did not return a listing in this check. | Try it if you need to compare compiler variants or nested include layouts. Verify your distribution and update path. |
| [Sarrus’s AMXXPawn vscode](https://marketplace.visualstudio.com/items?itemName=Sarrus.amxxpawn-vscode) | Separate AMXXPawn client for the shared Rust language server; partial `.sma` support. | AMXX listing: 0.2.0, July 24, 2023; 1,639 installs. Its original standalone source repository is archived; the current monorepo still contains the client. | Consider it for AMXXPawn editing. Verify completion and navigation in your project and keep the build on your own `amxxpc`. |
| [KliPPy's AMXXPawn Language](https://marketplace.visualstudio.com/items?itemName=KliPPy.amxxpawn-language) | Early AMXX-specific highlighting, completion and compiler integration, documented in the [author's thread](https://forums.alliedmods.net/archive/index.php/t-300661.html). | 0.7.5, October 26, 2018; 17,269 installs, the highest count in this set. | A historical option worth recognizing. Test your exact VS Code and AMXX combination before depending on its old release. |
| [Visual Studio Code AMXX-Editor on GameBanana](https://gamebanana.com/mods/602556) | A community download page, not another verified Marketplace extension ID. | No comparable install count or package contents verified here. | Useful for research, not a default installation recommendation. |

:::note[Adoption is not maintenance]
Marketplace installs are not active users. GitHub stars measure interest, not installs. npm counts package downloads, including automated ones. A repository push, a default-branch commit, and a published release are also different signals. None of these figures proves current compatibility.
:::

### Sarrus: one language server, two VS Code clients

The earlier extension implemented its analysis in TypeScript: see the [parser in the v1.12.0 client](https://github.com/Sarrus1/sourcepawn-studio/blob/v1.12.0/client/src/Providers/spParser.ts). In the rewrite, [SourcePawn Studio](https://github.com/Sarrus1/sourcepawn-studio#amxxpawn-support) provides a shared Rust language server. The monorepo keeps two VS Code clients: [SourcePawn Studio for SourcePawn](https://github.com/Sarrus1/sourcepawn-studio/blob/5d94885707e75f7fc7ae931424c83e1dd2208328/editors/code/package.json) and the separate [AMXXPawn vscode client](https://github.com/Sarrus1/sourcepawn-studio/blob/5d94885707e75f7fc7ae931424c83e1dd2208328/editors/code-amxxpawn/package.json). The latter [starts the server with `--amxxpawn-mode` and selects the AMXXPawn language](https://github.com/Sarrus1/sourcepawn-studio/blob/5d94885707e75f7fc7ae931424c83e1dd2208328/editors/code-amxxpawn/src/ctx.ts#L98-L124). In the README, the mode is described as looking for `.sma` rather than `.sp` files; the server also [reads an AMXX-specific settings namespace](https://github.com/Sarrus1/sourcepawn-studio/blob/5d94885707e75f7fc7ae931424c83e1dd2208328/crates/sourcepawn-studio/src/handlers/notification.rs#L183-L195).

AMXX Pawn and [legacy SourcePawn syntax](https://wiki.alliedmods.net/Introduction_to_SourcePawn_%28legacy_syntax%29) share many forms, but the project describes its AMXXPawn support as **partial**, not a promise that every construct works or that the compilers are interchangeable. [Issue #334](https://github.com/Sarrus1/sourcepawn-studio/issues/334) reports extension 0.2.0 looking for the SourceMod compiler (`spcomp`) instead of `amxxpc` in an AMX Mod X project. The [maintainer's reply](https://github.com/Sarrus1/sourcepawn-studio/issues/334#issuecomment-2111791206) also explains why Pawn syntax differences complicated the port. The open report is evidence of a reported limitation, not evidence that the separate AMXXPawn client does not exist or cannot be useful for editing. The [published AMXXPawn 0.2.0 package on Open VSX](https://open-vsx.org/api/Sarrus/amxxpawn-vscode/0.2.0) bundles an older executable named `sourcepawn_lsp`. Its client passes `--amxxpawn-mode` and still contains references to `spcomp`. That package was inspected, not run; the current monorepo source and the published package are not necessarily at the same revision. A newer SourcePawn Studio release does not establish a newer Marketplace AMXXPawn build. Keep the [explicit AMX Mod X build task](../../tutorials/amxx-vscode-workflow/) separate and try navigation on your own includes before switching.

## Add a builder or debugger when you need one

| Tool | Role | Activity and adoption |
| --- | --- | --- |
| [AMXXPack](../../guides/amxxpack-guide/) | A Node.js CLI that builds and packages Pawn projects. It is not a language extension or a server runtime. | [npm 1.5.3](https://registry.npmjs.org/amxxpack/1.5.3) was published March 28, 2026; repository push March 29; 27 GitHub stars and [230 npm downloads](https://api.npmjs.org/downloads/point/2026-11-02:2026-12-01/amxxpack) November 2–December 1, 2026. |
| [Garey27's AMXXPawn Remote Debugger](../../guides/amxx-debugger-guide/) | A VS Code adapter plus a native server module, not a compiler. Use logs first; only try this on an isolated test server. | [Marketplace](https://marketplace.visualstudio.com/items?itemName=Garey27.amxxpawn-remote-debug) 0.1.0, December 11, 2019; 2,564 installs. Adapter repo last push April 2024; server's latest release is the October 2020 prerelease. |

### Inspect a compiled plugin with Lysis

[BAILOPAN's original Lysis announcement](https://forums.alliedmods.net/showthread.php?t=170898) described a C# decompiler for SourceMod `.smx` files. [Peace-Maker’s Java port](https://github.com/peace-maker/lysis-java) also reads AMX Mod X `.amxx` files. Lysis is for inspecting a build, not editing or compiling `.sma` source. See [how to inspect your own `.amxx` with Lysis](../../guides/amxx-decompile-with-lysis/).

## What the public issue trackers show

Counts exclude pull requests. A closed issue may be fixed, moved, or closed with a workaround. A report that remains open is not proof every release is broken. These examples show what each status actually means.

| Repository | Open / closed | What is useful to know |
| --- | ---: | --- |
| [MrCatOff](https://github.com/MrCatOff/amxmodx-vs-extension/issues) | 0 / 0 | Its [1.1.0 release](https://github.com/MrCatOff/amxmodx-vs-extension/releases/tag/1.1.0) gives an activity signal, but there is no public issue response history to assess. |
| [Faktor](https://github.com/droads/VSC-Amxx-Pawn-All-IN/issues) | 6 / 6 | Open [#11](https://github.com/droads/VSC-Amxx-Pawn-All-IN/issues/11) reports a false missing-return warning on 1.12.5; latest behavior was not retested here. In closed [#5](https://github.com/droads/VSC-Amxx-Pawn-All-IN/issues/5), the maintainer linked a macro-loop diagnostic fix in 1.9.2. |
| [PawnForge](https://github.com/NiceFeatures/pawnforge-vscode/issues) | 0 / 1 | In closed [#1](https://github.com/NiceFeatures/pawnforge-vscode/issues/1), a maintainer build and a reporter reply confirmed cross-include Go to References worked in that case. |
| [KliPPy](https://github.com/rsKliPPy/amxxpawn-language/issues) | 11 / 5 | The [environment-path proposal #16](https://github.com/rsKliPPy/amxxpawn-language/issues/16) remains open. Closed [#3](https://github.com/rsKliPPy/amxxpawn-language/issues/3) records a Go to Definition fix; closed [#24](https://github.com/rsKliPPy/amxxpawn-language/issues/24) was a Marketplace discovery workaround. A later repository push does not change the default branch's [October 2018 latest commit](https://github.com/rsKliPPy/amxxpawn-language/commit/1157067b353e1e5317816c4c4ba5db22e6611f18). |
| [Sarrus's AMXX repository](https://github.com/Sarrus1/amxxpawn-vscode/issues) | 0 / 2 | Both [#1](https://github.com/Sarrus1/amxxpawn-vscode/issues/1) and [#2](https://github.com/Sarrus1/amxxpawn-vscode/issues/2) were closed when work moved, not because both issues were proven fixed. |
| [SourcePawn Studio’s shared tracker](https://github.com/Sarrus1/sourcepawn-studio/issues) | 34 / 243 across languages | The [AMXX compiler selection report #334](https://github.com/Sarrus1/sourcepawn-studio/issues/334) is open. The [AMXX support request #280](https://github.com/Sarrus1/sourcepawn-studio/issues/280) closed when it was moved. This tracker also serves SourcePawn, so its counts do not measure AMXX alone. |
| [AMXXPack](https://github.com/hedgefog/node-amxxpack/issues?q=is%3Aissue) | 0 / 9 | Issues [#21](https://github.com/hedgefog/node-amxxpack/issues/21) and [#22](https://github.com/hedgefog/node-amxxpack/issues/22) document maintainer work on include-dependent rebuilds and direct-file dependencies. The stable package contains those code paths; verify their behavior in your own project. |
| [Garey27's VS Code adapter](https://github.com/Garey27/vscode-amxx-debug/issues?q=is%3Aissue) | 2 / 0 | The maintainer answered the breakpoint question in [#1](https://github.com/Garey27/vscode-amxx-debug/issues/1); [#2](https://github.com/Garey27/vscode-amxx-debug/issues/2) asks about reading globals without pausing. Both remain open. |
| [Garey27's native server module](https://github.com/Garey27/amxx-debugger-server/issues?q=is%3Aissue) | 3 / 0 | Open [#3](https://github.com/Garey27/amxx-debugger-server/issues/3) reports a Linux startup crash. It was not reproduced here and is a reason to require an isolated test, not to assume the module is universally broken. |

## Choose a starting point

For a single plugin, use the [VS Code tutorial](../../tutorials/amxx-vscode-workflow/) and compare language support on a known-good source before replacing your build command. For multiple plugins or repeatable packaging use AMXXPack. For an existing legacy plugin, start with the [1.8.2 to 1.10 migration guide](../../guides/amxx-migrate-182-to-110/). You don't need a new editor to get reliable compiler output.

Read [how AMX Mod X development tools evolved](../amxx-tooling-history/) for the historical context, or [develop without an IDE](../amxx-ai-assisted-workflow/) if you want to work from a terminal or chat.
