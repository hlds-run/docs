---
title: Try AMX Mod X Pawn in the browser with Spider
description: Compile a tiny Pawn example online, identify the compiler version, and know when you need a local build.
---

Use [Spider](https://spider.limetech.io/) to check a short Pawn example before installing an editor or compiler. It can tell you whether the snippet compiles. It does **not** run the plugin or show what it would do on a game server.

## Compile one example

1. Open Spider and select **AMX Mod X** as the compiler target.
2. Replace the sample in the editor with this one. It declares two named numbers in an enum. The first is `1`, so the second is `2`.

~~~pawn
#include <amxmodx>

enum
{
    Counter_Start = 1,
    Counter_Next
};

public stock const PluginName[] = "Spider enum demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-spider-online-compiler/";
public stock const PluginDescription[] = "Print the next value of a small enum after a test load.";

public plugin_init()
{
    server_print("Next value: %d", Counter_Next);
}
~~~

3. Click **Compile**. Expect a compiler log headed **AMX Mod X Compiler 1.8.3-manual**, size information including **Total requirements**, and an enabled **Download** button. No game-server message is printed at this stage: [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) and [`server_print`](../../reference/amxx/amxmodx/server_print/) would run after the plugin is loaded on a server.

![Spider in AMX Mod X mode after compiling successfully, showing compiler version 1.8.3-manual, memory totals, and an enabled Download button](https://github.com/user-attachments/assets/c41312d6-01d1-49c2-ad88-c913e38ed03a)

*Expected result: the AMX Mod X compiler log and an enabled Download button.*

To see what a compile error looks like, remove the closing parenthesis from the print line and compile again. Restore it and recompile. Look for an error and line number in the output, not just for text highlighting in the editor.

:::caution[Use the target compiler for modern plugins]
The browser tool's AMX Mod X compiler reported `1.8.3-manual` in this check. Newer APIs and includes can differ from [AMX Mod X 1.10.0.5490](../../reference/amxx/). The five metadata declarations are ordinary Pawn syntax; [automatic loading of those names](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L164-L187) is a server-side feature of the 1.10 target, not something Spider verifies. If the browser fails or gives a surprising result, rerun the same code and includes locally before changing your plugin. Don't use this browser build as proof of deployment compatibility.
:::

## If you need a 1.10 API online

No updated public Spider deployment was verified. The AMX Mod X compiler file in the default branches of the [20 public direct forks checked](https://github.com/asherkin/spider/forks) matched the one served by Spider. This does not rule out a separate project, an unpublished build, or changes on other branches.

[NGZ's web compiler](https://amx.ngz.ro/) is a separate service, not a verified Spider fork. Its `AMX Mod X 1.10` option compiled a minimal [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/) example; a diagnostic reported **1.10.0.5474** in the December 3, 2026 check. That's newer than Spider, but older than the 5490 build used in these docs. Use hosted compilers with public, disposable examples only. Do not paste private code or credentials.

[Spider's source](https://github.com/asherkin/spider) documents the bundled compiler, and its [issue tracker](https://github.com/asherkin/spider/issues) records browser-specific reports. For final builds or game checks, use [the local compiler and a test server](../../tutorials/amxx-first-plugin/). For a repeatable editor build, see [the VS Code tutorial](../../tutorials/amxx-vscode-workflow/).
