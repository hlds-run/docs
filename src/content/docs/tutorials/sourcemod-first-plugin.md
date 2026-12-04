---
title: Compile your first SourceMod plugin
description: Compile a SourcePawn file and check that SourceMod loads it on a supported Source server.
---

This tutorial is for **Source**, not GoldSrc. You'll turn a SourcePawn file (`.sp`) into a SourceMod plugin (`.smx`) that writes one line when it loads. For Half-Life or Counter-Strike 1.6, follow [the AMX Mod X tutorial](../amxx-first-plugin/) instead.

## Get the compiler and write the plugin

Download the package for your platform from [AlliedModders' SourceMod downloads](https://www.sourcemod.net/downloads.php?branch=stable). The example was compiled with the Linux package from the [1.12 build archive](https://sm.alliedmods.net/smdrop/1.12/), build 7264. You'll need an [installed SourceMod test server](https://wiki.alliedmods.net/Installing_SourceMod) only for the final check. The compiler does not need a running server.

Extract the download and save this file in `addons/sourcemod/scripting`. Keep the compiler and its bundled `include/` folder together so the compiler can find `sourcemod.inc`.

```pawn title="startup_probe.sp"
#include <sourcemod>

#pragma semicolon 1
#pragma newdecls required

public Plugin myinfo =
{
    name = "Startup probe",
    author = "HLDS.run",
    description = "Writes a line when the plugin is loaded",
    version = "1.0",
    url = ""
};

public void OnPluginStart()
{
    PrintToServer("[startup_probe] loaded");
}
```

SourceMod reads `myinfo` to identify the plugin. It calls [`OnPluginStart`](https://sm.alliedmods.net/new-api/sourcemod/OnPluginStart) when the plugin starts, even if nobody is connected. [`PrintToServer`](https://sm.alliedmods.net/new-api/console/PrintToServer) writes to the **server** console, not the console or chat of a player in the game.

## Compile it

Run the following command from the `scripting` directory on Linux x86-64. On Windows, use `spcomp.exe startup_probe.sp -o startup_probe.smx`. See [the upstream compiler guide](https://wiki.alliedmods.net/Compiling_SourceMod_Plugins) for the batch scripts if you need to compile more than one file.

```sh
./spcomp64 startup_probe.sp -o startup_probe.smx
```

![SourcePawn Compiler 1.12.0.7264 prints the code, data and memory sizes, and the next output names startup_probe.smx.](../../../assets/sourcemod-startup-probe-spcomp.webp)

*The output of compiling this exact file on Linux, shown in a log viewer. The filename at the end comes from listing the generated artifact, not from a running game server.*

## Check it on a test server

Copy the generated `startup_probe.smx` to your server's `addons/sourcemod/plugins/` directory. From the server console, load the plugin once:

```text
sm plugins load startup_probe
sm plugins list
```

Expect `[startup_probe] loaded` when the plugin first loads and **Startup probe** in the list. If it was already loaded, test again with `sm plugins reload startup_probe`. The output is a startup marker, so it isn't meant to repeat every time a player joins.

Keep editing the `.sp` file locally. After each edit, compile again, replace the server's `.smx`, then reload it. Copying the source file to the server does not update the running plugin.
