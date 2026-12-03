---
title: Build your AMX Mod X plugin in VS Code
description: Add Pawn language support and build the same plugin with a repeatable VS Code task.
sidebar:
  order: 3
---

You can write the first examples in [a plain text editor such as Notepad](../amxx-before-your-first-plugin/). This lesson moves the same source and compiler into VS Code: change a line, run a build, and check the new result on your test server.

## Open a working plugin

Complete [Your first AMX Mod X plugin](../amxx-first-plugin/) first. On Windows or Linux, use the same extracted [AMX Mod X 1.10.0.5490 base package](https://github.com/alliedmodders/amxmodx/releases/tag/1.10.0.5490), with `announce_ready.sma` beside the compiler in `addons/amxmodx/scripting`. Open **that scripting folder** in [VS Code](https://code.visualstudio.com/). Its Explorer should show `announce_ready.sma` and the `include` directory. On Linux this assumes you already have the compiler and any required 32-bit libraries working.

In the Extensions view, install [AMXX Pawn All-In by Faktor](https://marketplace.visualstudio.com/items?itemName=Faktor.amxx-pawn-all-in). Check the publisher and ID `Faktor.amxx-pawn-all-in`: several extensions have nearly the same name. Open `announce_ready.sma`. Try **Go to Definition** on [`client_print`](../../reference/amxx/amxmodx/client_print/). If the extension resolves the include, it should open the declaration in your package's `include/amxmodx.inc`. This check is separate from compilation.

## Make the compiler a build task

Create `.vscode/tasks.json` inside the open folder:

~~~json title=".vscode/tasks.json"
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "Build announce_ready with AMX Mod X",
      "type": "process",
      "command": "${workspaceFolder}/amxxpc",
      "windows": {
        "command": "${workspaceFolder}/amxxpc.exe"
      },
      "args": ["announce_ready.sma"],
      "options": {
        "cwd": "${workspaceFolder}"
      },
      "group": {
        "kind": "build",
        "isDefault": true
      },
      "problemMatcher": []
    }
  ]
}
~~~

Run **Tasks: Run Build Task** from the Command Palette. Look for `Done.` in the terminal and a newly written `announce_ready.amxx` in the open folder. This [VS Code process task](https://code.visualstudio.com/docs/debugtest/tasks) calls the same local `amxxpc` as the first tutorial, from the same directory. It does not depend on the extension's compile button or send anything to the game server.

:::note[Where to look for errors]
This example leaves compiler diagnostics in the task terminal. The editor's squiggles come from its own analysis and may differ from compiler output. If the task fails, read the compiler message and line number before using a previously built `.amxx` file.
:::

## Change one line and check the result

1. In `announce_ready.sma`, change the chat reply from `You are ready.` to `Built in VS Code.` Save the file and run the build again.
2. Follow [Load and check the plugin](../amxx-first-plugin/#load-and-check-the-plugin) to copy the fresh artifact to your test server and reload it. If `plugins.ini` already contains `announce_ready.amxx`, do not add a second entry.
3. Type `/ready` in game chat. Expect **Built in VS Code.** If the old message still appears, check you copied the new artifact and changed map or restarted the server.

You now have a repeatable edit, build, and test loop. For other language extensions and what to check before switching, see [Choose VS Code language support for AMX Mod X](../../guides/amxx-vscode-extensions/).

For practice finding a workflow rather than a function, open [Search for AMXXPack in Guides](../../search/?q=AMXXPack&scope=guides). Find the [project build guide](../../guides/amxxpack-guide/) and check when it recommends a project builder instead of this one-file task.
