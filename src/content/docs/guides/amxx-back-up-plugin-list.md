---
title: Back up and roll back a change to the AMX Mod X plugin list
description: Make a reversible one-line change, compare it to a backup, and verify that the right plugin stopped and started.
---

Use this guide if you want to test the server without an optional plugin and put the existing setup back afterward. You can do it without deleting or replacing the plugin binary. Practice on a private test server before making changes for other players.

## 1. Identify the entry and save a copy

In the server console, run `amxx plugins` and note the exact **file** for the plugin. The displayed title is not necessarily the file name. This example uses `order_probe_a.amxx` from [the startup-order tutorial](../../tutorials/amxx-check-plugin-startup-order/), but any disposable optional plugin works. If it is a companion that provides functionality to other plugins, use an independent test plugin instead.

In the active instance's `addons/amxmodx/configs/` directory, make a copy of the active list. For the default `plugins.ini`, a backup name like `plugins.ini.before-test` is clear and won't be read as an additional `plugins-*.ini` list. Using a file manager, **duplicate the file, then rename the copy**. On a Linux shell in that directory, use:

~~~sh
cp -i plugins.ini plugins.ini.before-test
~~~

If a backup already exists, keep it and choose a new backup name. A backup should record the state you are about to change, not overwrite the previous good state.

## 2. Make and check one narrow change

Open the active list in a plain text editor. Add a semicolon at the start of the target line. Leave any option and every other line intact: if you later restore the entry, you want the old settings back too.

~~~ini
; order_probe_a.amxx
~~~

Compare your edited list against the backup with a file-diff tool or, on Linux, `diff -u plugins.ini.before-test plugins.ini`. You should see one removed line and its commented replacement, with no unrelated edits. Don't continue if the diff shows unexpected changes.

![Terminal diff shows a single active plugin line replaced by a commented line, followed by a backup restore and a successful comparison.](../../../assets/amxx-plugin-list-backup.webp)

*Actual one-line edit, diff, and byte-for-byte restore on a local copy of the AMXX 1.10.0.5490 list. Restarting a game server is not part of this offline check.*

The [pinned list reader](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L86-L111) strips the semicolon and the text after it. Commenting out one occurrence does not veto another active entry. If you have entries for the same file in separate lists, refer to [map-specific plugin lists](../../tutorials/amxx-first-map-plugin/).

## 3. Test, then restore

Reload the same test map. Run `amxx plugins` again. The target should be **absent**, not `bad load`, and the other plugins should still be there. If the target remains active, first check whether you edited [the right instance and config](../amxx-find-active-installation/) and whether a second active list includes it. If other plugins stopped working, restore the previous list before making any more changes.

To roll back, first compare the current list with the backup again. If the only difference is your one edit, copy `plugins.ini.before-test` back over `plugins.ini`. On Linux, `cp -i plugins.ini.before-test plugins.ini` prompts before replacing it. If someone made unrelated edits in the meantime, **undo just your edit** rather than restoring the whole file.

Reload the same map once more. Verify that the exact file is back in `amxx plugins` and that the feature works. Restoring a list on disk is not the final check: the server must read it again.
