---
title: Format Pawn strings without overwriting their inputs
description: Choose format or formatex according to buffer ownership, and avoid in-place string corruption when adding prefixes or suffixes.
---

When adding a prefix to an existing string, the old text must remain readable until the formatter has consumed it. A faster native does not help if it starts writing over the string it is still reading.

~~~mermaid
flowchart TD
    Start["Build an output string"] --> Share{"Does an input use the destination buffer?"}
    Share -->|Yes| Copy["Use format for supported in-place calls"]
    Share -->|No| Direct["Use formatex and keep buffers separate"]
    Copy --> Output["Pass the result onward as data"]
    Direct --> Output
~~~

## Choose the formatter by how you pass the buffers

- **Separate output:** [`formatex`](../../reference/amxx/string/formatex/) writes directly to the destination. Use it when the format template and all string arguments live elsewhere.
- **Same buffer as a string input:** [`format`](../../reference/amxx/string/format/) handles supported calls such as `format(text, charsmax(text), "[map] %s", text)` by formatting in a temporary buffer and copying back.
- **A substring is still part of the original array.** Do not use `formatex` with `text[3]` as a string argument while writing to `text`. For intricate buffer layouts, use a separate output buffer rather than relying on how the overlap check is implemented.

The [pinned implementation of both natives](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/string.cpp#L680-L728) shows the direct write and copy-back paths. Neither native can infer whether a longer message fits your intended display. Use `charsmax` for the write bound, and size for the longest prefix and input you mean to preserve.

~~~pawn playground title="format_buffers.sma"
#include <amxmodx>

public stock const PluginName[] = "Format buffer demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-format-with-overlapping-buffers/";
public stock const PluginDescription[] = "Show separate-buffer and in-place formatting.";

public plugin_init()
{
    register_srvcmd("format_buffers_demo", "CommandFormatDemo");
}

public CommandFormatDemo()
{
    new map[64], status[96];
    get_mapname(map, charsmax(map));

    formatex(status, charsmax(status), "active map: %s", map);
    server_print("Separate: %s", status);

    format(status, charsmax(status), "[cycle] %s", status);
    server_print("In place: %s", status);

    return PLUGIN_HANDLED;
}
~~~

## Check the exact output

On `de_dust2`, expect `Separate: active map: de_dust2` and `In place: [cycle] active map: de_dust2`. Change to a different map and check that both outputs preserve the map name. This catches problems that merely compiling the file does not. When printing the rendered string, use a fixed `"%s"` format or a larger fixed template as above; do not reinterpret the rendered text as a template. See [Pawn format strings](../../concepts/amxx-pawn-format-strings/) for details on placeholders.
