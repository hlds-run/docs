---
title: Debug a Pawn plugin in VS Code with Garey27's debugger
description: Check the VS Code adapter and native AMX Mod X module on an isolated test server.
---

Use [AMX Mod X built-in debug traces](https://wiki.alliedmods.net/Debugging_Plugins_%28AMX_Mod_X%29) first when you already have a runtime error. Garey27's debugger targets a different problem: stopping at a line in your own plugin and inspecting local state. You need the exact source used to build the running `.amxx`.

## Check the two components

- **Editor:** [AmxxPawn Remote Debugger](https://marketplace.visualstudio.com/items?itemName=Garey27.amxxpawn-remote-debug), extension ID `Garey27.amxxpawn-remote-debug`. [The adapter's source](https://github.com/Garey27/vscode-amxx-debug) is separate from the server component. This is not the similarly named SourcePawn debugger.
- **Server:** [AMX Mod X Debug Server](https://github.com/Garey27/amxx-debugger-server), a native module. The [0.1 b24 prerelease](https://github.com/Garey27/amxx-debugger-server/releases/tag/0.1-b24) shipped separate Linux and Win32 archives in 2020. Archive availability does not establish support for current AMX Mod X, HLDS, or ReHLDS versions. Upstream calls it a work in progress, and a [Linux startup crash report](https://github.com/Garey27/amxx-debugger-server/issues/3) remains open. See the [original AlliedModders thread](https://forums.alliedmods.net/showthread.php?t=320230) for its setup context.

:::caution[Use an isolated test server only]
Keep VS Code and HLDS on the same isolated machine or VM and block inbound debug traffic from other machines. The [prerelease module source](https://github.com/Garey27/amxx-debugger-server/blob/0.1-b24/src/debugger.cpp#L1004-L1020) binds the debug listener on all interfaces. Do not expose it on a public server or forward its port. Pausing a plugin can interrupt normal game-server work.
:::

## Try one breakpoint

1. On a disposable test instance, choose the module for the platform and architecture of the **server process**, not the editor. Put it in `addons/amxmodx/modules/` and add a `debugger` line in `addons/amxmodx/configs/modules.ini`, as documented by the [server project](https://github.com/Garey27/amxx-debugger-server#build-and-run).
2. Build your plugin with debug information and add `debug` after its filename in `addons/amxmodx/configs/plugins.ini`, following the [built-in debugging guide](https://wiki.alliedmods.net/Debugging_Plugins_%28AMX_Mod_X%29). Start the server and verify that the module and plugin loaded before connecting.
3. Open the source in VS Code. If a breakpoint cannot be placed, check the language mode: the [extension manifest](https://github.com/Garey27/vscode-amxx-debug/blob/master/package.json#L57-L81) contributes breakpoints for `amxxpawn`. Add an **AmxxPawn Debugger** launch configuration in **Run and Debug**. The [adapter implementation](https://github.com/Garey27/vscode-amxx-debug/blob/master/src/amxxRuntime.ts#L154-L166) connects to `localhost:1234`; do not assume alternate host or port settings are implemented.
4. Place a breakpoint in a callback you can trigger **after** connecting, such as the greeting handler in the [command tutorial](../../tutorials/amxx-command-arguments/). Invoke the command, inspect its variables, and resume. Stopping on the expected source line is the check that the pieces are working together.

If the module fails to load, stop rather than trying old binaries on a live server. If it loads but the debugger doesn't stop, confirm that the source matches the deployed binary, rebuild with debug information, and use a line that runs after connecting. For incompatible setups, remove the module and use normal debug traces or targeted console logging instead.
