---
title: Try AMX Mod X Pawn in the browser with Spider
description: Compile a tiny Pawn example online, identify the compiler version, and know when you need a local build.
---

Use [Spider](https://spider.limetech.io/) to check a short Pawn example before installing an editor or compiler. It can tell you whether the snippet compiles. It does **not** run the plugin or show what it would do on a game server.

## Compile one example

1. Open Spider and select **AMX Mod X**, not **SourceMod**. SourceMod uses a different compiler and API.
2. Replace the sample in the editor with this one. It declares two named numbers in an enum. The first is `1`, so the second is `2`.

~~~pawn
#include <amxmodx>

enum
{
    Counter_Start = 1,
    Counter_Next
};

public plugin_init()
{
    server_print("Next value: %d", Counter_Next);
}
~~~

3. Click **Compile**. Expect a compiler log headed **AMX Mod X Compiler 1.8.3-manual**, size information including **Total requirements**, and an enabled **Download** button. No game-server message is printed at this stage: [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) and [`server_print`](../../reference/amxx/amxmodx/server_print/) would run after the plugin is loaded on a server.

To see what a compile error looks like, remove the closing parenthesis from the print line and compile again. Restore it and recompile. Look for an error and line number in the output, not just for text highlighting in the editor.

:::caution[Use the target compiler for modern plugins]
The browser tool's AMX Mod X compiler reported `1.8.3-manual` in this check. Newer APIs and includes can differ from [AMX Mod X 1.10.0.5490](../../reference/amxx/). If the browser fails or gives a surprising result, rerun the same code and includes locally before changing your plugin. Don't use this browser build as proof of deployment compatibility.
:::

[The Spider repository](https://github.com/asherkin/spider) documents the bundled compiler; its [issue tracker](https://github.com/asherkin/spider/issues) is a place to check browser-specific problems. When you're ready to see the in-game result, follow [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/). For a repeatable editor build, see [the VS Code tutorial](../../tutorials/amxx-vscode-workflow/).
