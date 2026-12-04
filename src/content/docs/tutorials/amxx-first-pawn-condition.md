---
title: Write your first Pawn condition
description: Use a Boolean and test both boundaries of a range with one AMX Mod X server command.
---

A range check sounds simple until you have to decide whether the endpoints count. Build a tiny AMX Mod X plugin that accepts counts from **1 through 5**, then test the two edges and the numbers just outside them. You'll need the compiler and test server from [Your first AMX Mod X plugin](../amxx-first-plugin/).

## Save and compile the plugin

```pawn title="range_probe.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Range probe", "1.0", "HLDS.run");
    register_srvcmd("amxx_check_range", "check_range");
}

public check_range()
{
    new const examples[] = {0, 1, 5, 6};

    for (new i = 0; i < sizeof examples; i++)
    {
        new count = examples[i];
        new bool:accepted = (count >= 1 && count <= 5);

        if (accepted)
            server_print("[range_probe] %d: accepted", count);
        else
            server_print("[range_probe] %d: rejected", count);
    }
}
```

The left comparison checks the minimum; the right checks the maximum. With `&&`, both must be true. Writing `||` instead would let every example through: `0` is below the maximum and `6` is above the minimum, so each satisfies at least one side. The `bool:` tag tells Pawn that `accepted` represents a true/false value. For the role of tags in Pawn, see [Declarations and tags](../../concepts/amxx-pawn-declarations-and-tags/).

Compile with `./amxxpc range_probe.sma` on Linux or `amxxpc.exe range_probe.sma` on Windows.

![AMX Mod X Compiler 1.10.0.5490 ends with Done and lists the generated range_probe.amxx.](../../../assets/amxx-first-condition-compiler.webp)

*Actual compiler output and the generated filename, not output from running the plugin on a server.*

## Compare the four results

Install `range_probe.amxx` on your test server and run `amxx_check_range` in its console. The command registered by [`register_srvcmd`](../../reference/amxx/amxmodx/register_srvcmd/) is for the server console. Expect these four lines:

```text
[range_probe] 0: rejected
[range_probe] 1: accepted
[range_probe] 5: accepted
[range_probe] 6: rejected
```

Now change `count <= 5` to `count < 5`, rebuild and reload. Only the line for `5` should change to **rejected**. Testing the exact endpoint shows the difference between inclusive and exclusive comparisons; testing just a number in the middle would miss it.
