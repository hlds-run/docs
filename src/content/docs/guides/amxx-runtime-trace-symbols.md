---
title: Get source line numbers in an AMX Mod X runtime trace
description: Rebuild a Pawn plugin with debug symbols, enable tracing for that one plugin, and match the trace to the exact source you deployed.
---

If the plugin loads but a command fails with a runtime error, a source trace can show the line that failed and the callback that reached it. Two things have to be true: the `.amxx` contains symbolic information, and AMX Mod X starts that plugin in debug mode. A successful compile does not prove either. If the plugin never loaded, start with the [bad-load guide](../amxx-plugin-wont-load/) instead.

## 1. Build the same source with and without symbols

Use this probe only on a disposable test server. It takes its divisor from the **server** console so you can test both a normal path and an intentional division-by-zero error without changing the source.

~~~pawn title="trace_probe.sma"
#include <amxmodx>

public stock const PluginName[] = "Trace probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-runtime-trace-symbols/";
public stock const PluginDescription[] = "Trigger a controlled arithmetic error for a private debugger exercise.";

public plugin_init()
{
    register_srvcmd("amxx_trace_probe", "command_trace_probe");
}

public command_trace_probe()
{
    new argument[12];
    read_argv(1, argument, charsmax(argument));
    trace_probe_value(str_to_num(argument));
    return PLUGIN_HANDLED;
}

stock trace_probe_value(divisor)
{
    new result = 42 / divisor;
    server_print("[trace-probe] Result: %d", result);
}
~~~

From the AMX Mod X scripting directory, using the compiler and includes that match your target, build both variants:

~~~sh
./amxxpc trace_probe.sma -d1 -otrace-no-symbols.amxx
./amxxpc trace_probe.sma -d2 -otrace-debug.amxx
~~~

Both builds can finish with `Done.` On AMX Mod X 1.10.0.5490, `-d1` keeps checks such as array bounds but omits symbolic information. `-d2` keeps the checks *and* emits symbols; `-d3` also disables the compiler's peephole optimization and isn't necessary just to get a trace. Use explicit flags in a build job so a wrapper's defaults don't decide what lands on the server. These switches are set in the [pinned compiler implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L1112-L1125).

![Compiler output for two successful builds, followed by a binary check showing AMX_FLAG_DEBUG unset for -d1 and set for -d2.](../../../assets/amxx-runtime-trace-symbols.webp)

*Actual AMX Mod X 1.10.0.5490 compiler output and an offline inspection of the resulting binaries. It checks the symbol flag and the size of the appended debug section, not server behavior.*

## 2. Enable tracing for just the debug build

Copy `trace-debug.amxx` to `addons/amxmodx/plugins/`. Confirm the test server uses `amx_debug 1` (targeted debugging) rather than forcing every plugin into debug mode. Add the following line to the active plugin list, leaving the other build unlisted. Reload the map: a plugin-list edit doesn't change a plugin already running in memory.

~~~ini title="plugins.ini"
trace-debug.amxx debug
~~~

In the server console:

~~~text
amxx plugins
amxx_trace_probe 2
amxx_trace_probe 0
~~~

The first probe should print `[trace-probe] Result: 21`. The second should report a divide-by-zero runtime error and include the source location for the division; the calling frame should point to `command_trace_probe`. Check the server console and `addons/amxmodx/logs/`. These are expected results for your test server, not a captured live run.

This exercises AMXX's built-in trace without opening a network debugger. If you need breakpoints and live local variables after identifying the problem, that's a [different workflow](../amxx-debugger-guide/).

## 3. Diagnose the result before changing code

| What you see | Next check |
| --- | --- |
| `Plugin not compiled with debug option` | AMXX was asked to debug the file but the binary lacks symbols. Check for stale output, an overriding compiler flag, or deploying the `-d1` variant. |
| Runtime error but no source trace | Check the entry for that exact file and which map-specific plugin lists are active. A symbol-bearing binary is not sufficient on its own. |
| Trace exists, but the nearby source has unrelated code | Match the trace to the exact source revision and build artifact before trusting the line number. An edit above the failing line can shift every location below it. |
| Command is unknown | Check that the plugin actually started before interpreting debug behavior. |

The [pinned loader](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/modules.cpp#L185-L226) checks the compiled AMX flag and reads the debug section only when debugging is requested. Batch-wide debug mode can change the normal execution path, so don't use a debug reproduction as a production performance measurement.

Save the trace alongside the exact source revision, compiler version and artifact checksum. Remove the test plugin entry and reload the map after reproducing the error. To diagnose a real plugin, find the first frame from your source, check its inputs, and retest that same command after the fix.
