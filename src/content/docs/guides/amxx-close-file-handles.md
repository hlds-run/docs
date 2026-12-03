---
title: Close files after reading them in AMX Mod X
description: Pair each successful file open with a close, including empty files and early returns.
---

Use [`fopen`](../../reference/amxx/file/fopen/) to open a file stream and [`fclose`](../../reference/amxx/file/fclose/) when you are done. Losing the Pawn variable or returning from a callback doesn't close the stream. If a function only needs one line, keep both operations in that function so its callers can't accidentally leak the handle.

## Read one line and close it on every successful open

Use [AMX Mod X 1.10.0.5490](../../reference/amxx/) on a private test server. Save this as `file_resource_demo.sma`, then [compile and load the plugin](../../tutorials/amxx-first-plugin/).

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "File lifetime demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds.run/";
public stock const PluginDescription[] = "Reads a test file and closes it before returning.";

public plugin_init()
{
    register_srvcmd("amxx_resource_file_demo", "file_demo");
}

public file_demo()
{
    new line[128];
    if (read_first_line("addons/amxmodx/configs/resource-demo.txt", line, charsmax(line)))
    {
        trim(line);
        server_print("[file demo] %s", line);
    }
    else
    {
        server_print("[file demo] No readable first line.");
    }

    return PLUGIN_HANDLED;
}

bool:read_first_line(const path[], line[], maxChars)
{
    new file = fopen(path, "rt");
    if (file == 0)
    {
        return false;
    }

    new length = fgets(file, line, maxChars);
    fclose(file);
    return length > 0;
}
~~~

- [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) calls [`register_srvcmd`](../../reference/amxx/amxmodx/register_srvcmd/). The command uses [`charsmax`](../../reference/amxx/string_const/charsmax/) for the buffer length, [`trim`](../../reference/amxx/string/trim/) to remove surrounding whitespace, [`server_print`](../../reference/amxx/amxmodx/server_print/) for feedback, and [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) to finish the command.
- If [`fopen`](../../reference/amxx/file/fopen/) returns zero, there is nothing to close. Otherwise run [`fgets`](../../reference/amxx/file/fgets/) and then close the stream **before** checking what the read returned. This covers both a readable line and an empty file. Never put an early return between the successful open and the close unless it also releases the stream.

## Check success, empty input, and a missing file

1. In the server's mod directory, put one line, `ready`, in `addons/amxmodx/configs/resource-demo.txt`. Run `amxx_resource_file_demo` in the server console. Expect **[file demo] ready**.
2. Empty the file and run the command again. Expect **No readable first line.** The open still succeeds in this case, so the stream still needs to close.
3. Rename the file and repeat. Expect the same console result, but this time the open failed and there is no stream to release.

If a file must stay open across callbacks, store it under one explicit owner, close it on the stop or replacement path, and use [`plugin_end`](../../reference/amxx/amxmodx/plugin_end/) as the last cleanup path for that owner. Close it once and clear the stored value. Don't wait for a map change to release files that should already be closed.

:::note[Advanced: what “Too many open files” can mean]
The default AMX Mod X backend uses [C file streams](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CFileSystem.h#L163-L183) and [closes the underlying stream explicitly](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CFileSystem.h#L231-L238). When the process reaches its [file-descriptor limit](https://man7.org/linux/man-pages/man2/open.2.html), new opens can fail even in unrelated parts of the server. Missing logs or a failing map change may be symptoms, not proof of which code leaked. Don't raise the limit as a substitute for finding the unbalanced opens.
:::

In the [Skin System thread](https://forums.alliedmods.net/archive/index.php/t-262077.html), a server operator reported map-change crashes and Metamod unable to open its config. A code review identified early returns that skipped the close in the plugin's file paths. The [In-Game Advertisement System fix](https://forums.alliedmods.net/showthread.php?p=642199#post642199) is a separate example of a successful match returning before closing the stream. These are historical examples, not proof that every map-change crash is a file leak. See [Resource ownership and handle lifetimes](../../concepts/amxx-resource-ownership/) for why this is different from AMX Mod X arrays and menus.
