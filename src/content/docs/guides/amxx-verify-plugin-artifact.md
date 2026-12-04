---
title: Verify the AMX Mod X plugin you copied
description: Compare the fresh compiler artifact with the server copy before diagnosing plugin load or behavior.
---

Your GoldSrc plugin compiles, but the server still behaves like the old version. Before editing the Pawn code again, compare the `.amxx` you just built with the one in the server's actual mod directory. A matching filename does not prove that the bytes match.

## Compare the two files

Build the plugin and check that this run succeeded. Then locate the exact output named in the current build. On your test server, find the corresponding artifact under `addons/amxmodx/plugins/` in the active game mod. For a remote server, run the second hash command there, or download its plugin file to a temporary directory and hash that copy locally.

In this local example, `build/` contains the new artifact and `test-mod/` stands in for the server's mod directory:

```sh
sha256sum build/version_probe.amxx test-mod/addons/amxmodx/plugins/version_probe.amxx
```

Compare the two hexadecimal strings. The paths after them should differ. On macOS use `shasum -a 256` instead of `sha256sum`; in PowerShell, use `Get-FileHash -Algorithm SHA256` on each path. The file hash measures the bytes, not the timestamp or the plugin version displayed in AMX Mod X.

![Two SHA-256 comparisons: the first pair differs; the second pair matches after copying the new version_probe.amxx artifact.](../../../assets/amxx-artifact-sha256.webp)

*Actual SHA-256 output from two versions of an AMX Mod X 1.10.0.5490 plugin. A stale copy was replaced in a local test directory; no live server was modified.*

- **Different hashes:** the two files are not identical. Double-check the active mod directory, copy the new build to the correct plugin path, and compare again.
- **Same hash:** the file on disk matches the build. It may still not be loaded, or the already loaded plugin may be the previous copy.

## Check the active plugin list

After applying the update on a test server, change the map or restart at a suitable time, then run `amxx plugins` in the **server** console. Confirm that your plugin is listed and running. For a plugin that isn't listed, verify the filename in the active `addons/amxmodx/configs/plugins.ini` and check for map-specific rules, as described in the [official configuration guide](https://wiki.alliedmods.net/Configuring_AMX_Mod_X).

A matching hash answers **which file is on disk**. The plugin list answers **what AMX Mod X loaded**. If the file matches but loading still fails, see [Diagnose a plugin that won't load](../amxx-plugin-wont-load/).
