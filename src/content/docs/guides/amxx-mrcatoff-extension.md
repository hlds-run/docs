---
title: Set up MrCatOff's AmxModX Language extension
description: Point VS Code at your own compiler and verify include discovery in flat and AMXXPack workspaces.
---

Install [AmxModX Language by MrCatOff](https://marketplace.visualstudio.com/items?itemName=MrCatOff.amxmodx-language). Confirm the extension ID `MrCatOff.amxmodx-language` and check its [source and settings](https://github.com/MrCatOff/amxmodx-vs-extension) for the version you are installing. The extension includes language support, not the AMX Mod X compiler. Open a workspace where you can already build at least one plugin with the official compiler.

## Choose how the extension finds includes

- **Flat project:** Set `amxmodx.compiler.executablePath` to your working `amxxpc` (`amxxpc.exe` on Windows). Set `amxmodx.compiler.includePaths` to the actual include directories your compiler uses, including the target AMX Mod X package and any third-party headers.
- **AMXXPack project:** Open the directory containing `.amxxpack.json`. The default project mode looks for that file and uses its include settings. If you've moved it, set `amxmodx.project.configFile` to its location. For packaging, still use the [AMXXPack build command](../amxxpack-guide/): discovering headers for editing is not the same as assembling every project artifact.

## Verify navigation and compilation separately

1. Open a file with one project include as well as a stock one. Use **Go to Definition** on a symbol from each. Check the exact header you end up in, particularly if your machine has multiple AMX Mod X versions.
2. Run **AmxModX: Compile plugin**. Check **AmxModX Compiler** for the result and confirm where the new binary was written. Compare it with the warnings and output location from your [known-good build task](../../tutorials/amxx-vscode-workflow/). Don't assume the editor's one-file command builds other plugins or assets.
3. Load the fresh binary on a test server. If only navigation is wrong, compare include paths. If the editor command fails but the terminal build works, compare the selected compiler executable and arguments before editing Pawn code.

These are checks to run on your own workspace, not a compatibility guarantee. To compare other extensions without changing your build, see [Choose VS Code language support for AMX Mod X](../amxx-vscode-extensions/).
