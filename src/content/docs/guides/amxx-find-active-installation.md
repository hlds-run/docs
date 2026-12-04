---
title: Find the AMX Mod X folders your GoldSrc server uses
description: Identify the active game directory and distinguish Pawn sources, compiled plugins, and runtime configuration.
---

If you have more than one GoldSrc game or server instance on disk, the folder that contains `addons/amxmodx` may not be the one your server is reading. Find the live instance and its game directory before you copy a plugin or change a config.

## 1. Find the game directory for this instance

Open the launch script or your host's start settings. Check the game selector and the installation path for the **instance you are about to change**. The common directory names are `valve/` for the original Half-Life, `cstrike/` for Counter-Strike 1.6, and `dod/` for Day of Defeat. For example, `-game cstrike` selects `cstrike/` in that server installation; it doesn't select a copy in your Steam client or in a folder where you unpacked a download.

If you use a hosting panel, check the selected server in the panel's file browser instead of using a path copied from a tutorial. On a machine with multiple instances running the same mod, the mod folder name alone isn't enough. Match the launch settings to the instance's actual installation directory.

In its **server console**, run `meta list`. Look for an AMX Mod X entry and then run `amxx version`. A successful command confirms AMXX is loaded on that instance. It doesn't tell you which of two identically named directories you have open in your file manager. If MetaMod itself is missing, see [Diagnose a Metamod plugin that does not load](../metamod-plugin-wont-load/).

## 2. Open the correct location for the file

The table shows default paths relative to the selected game directory; for Counter-Strike 1.6, put `cstrike/` in front of each path.

| File | Default location | What uses it |
| --- | --- | --- |
| `example.sma` | `addons/amxmodx/scripting/` is a convenient working copy; you can also keep it in a separate project. | The Pawn compiler. Editing it won't change the running plugin. |
| `example.amxx` | `addons/amxmodx/plugins/` | The AMX Mod X loader. This is the compiler output; renaming an `.sma` does not create it. |
| `plugins.ini` | `addons/amxmodx/configs/` | The loader's main list of which Pawn plugins to start. An extra `.amxx` sitting in the folder isn't enough. |
| `amxx.cfg` | `addons/amxmodx/configs/` | Server command settings for AMX Mod X. It is not a list of plugin files. |

![A terminal listing of a local fixture with both valve and cstrike; only cstrike has a compiled order_probe_a.amxx, separate from the Pawn source and the two config files.](../../../assets/amxx-active-installation-folders.webp)

*Actual files listed from a local example using the AMX Mod X 1.10.0.5490 package and a freshly built example. The example contains two game paths; it is not a screenshot of a running server.*

On a standard installation, the main list contains the filename `example.amxx`, not the complete path or the `.sma` filename. A managed or customized server can override the standard list and plugin directory. Check `addons/amxmodx/configs/core.ini` for `amxx_plugins` and `amxx_pluginsdir` if you suspect such an override, but don't change them merely to install one plugin. The [pinned startup code](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L422-L435) sets the default directories, and the [pinned loader](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L511-L518) reads the main list and applicable additional lists.

Before carrying on, write down the instance name and the exact plugin and config paths you will use. To build and install your first real example, continue with [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/).
