---
title: Fit text into a Pawn buffer
description: Build a server-console command that keeps as much of a map name as fits in a short buffer.
---

Make a short label from the current map name, then change the size of the label and see how the result changes. This exercise assumes you can [compile and load an AMX Mod X plugin](../amxx-first-plugin/).

## Save and compile the command

```pawn playground title="map_label.sma"
#include <amxmodx>

public stock const PluginName[] = "Map labels";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-bounded-text-buffer/";
public stock const PluginDescription[] = "Builds a map label within a fixed string buffer.";

public plugin_init()
{
    register_srvcmd("amxx_map_label", "print_map_label");
}

public print_map_label()
{
    new map[64], label[8];

    get_mapname(map, charsmax(map));
    copy(label, charsmax(label), map);

    server_print("[map_label] %s -> %s (%d/%d used)",
        map, label, strlen(label), charsmax(label));
}
```

[`get_mapname`](../../reference/amxx/amxmodx/get_mapname/) fills the first buffer. [`copy`](../../reference/amxx/string/copy/) copies from it to the second, so the length you pass must belong to **`label`**, not to the longer source buffer.

Run `./amxxpc map_label.sma` from the compiler's scripting directory, or `amxxpc.exe map_label.sma` on Windows.

## Try two buffer sizes

Load the plugin on your test server and enter `amxx_map_label` in the **server** console on a map with a name of at least eight ASCII characters. On `de_dust2`, for example, the expected line is:

```text
[map_label] de_dust2 -> de_dust (7/7 used)
```

`sizeof label` is 8: that's the total number of cells. [`charsmax(label)`](../../reference/amxx/string_const/charsmax/) is 7: one cell is reserved for the terminating zero. [`strlen(label)`](../../reference/amxx/string/strlen/) answers a different question: how much text is there right now? A shorter map name uses fewer cells, but the array capacity stays the same.

Change `label[8]` to `label[12]`, compile and install the new artifact, then reload the plugin by changing the map. No length argument needs editing. On `de_dust2` the expected result is now `de_dust2 (8/11 used)`. Both outputs are examples to compare against your own server.

This exercise uses ASCII map names. A capacity bound is not a displayed-width limit: it does not measure pixels or promise a visible-character boundary for arbitrary UTF-8 input. For field width and display formatting, see [Pawn format strings](../../concepts/amxx-pawn-format-strings/).
