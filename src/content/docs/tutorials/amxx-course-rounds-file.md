---
title: Save a round counter to a file
description: Write and read one bounded value in the AMX Mod X data directory, then check it across a map change.
---

[Course](../amxx-scripting-course/) · Previous: [Observe a round-start log event](../amxx-first-round-log-event/).

On a private CS 1.6 server with AMX Mod X 1.10.0.5490, turn the round observer into a counter. This version keeps one total across maps. Only install **one** course counter plugin at a time: later chapters use the same server command, `course_rounds`.

## Keep one number when the plugin reloads

```mermaid
flowchart LR
    A["Plugin loads"] --> B["Read the saved integer or start at zero"]
    B --> C["Round_Start increments the in-memory total"]
    C --> D["Write the new total and close the file"]
    D -->|Reload| A
```

~~~pawn playground title="course_rounds_file.sma"
#include <amxmodx>
#include <amxmisc>

public stock const PluginName[] = "Course round counter: file";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-course-rounds-file/";
public stock const PluginDescription[] = "Saves the round count to a file and restores it on the next map.";

const MAX_ROUNDS = 9999;
new g_rounds;
new g_path[128];

public plugin_init()
{
    get_datadir(g_path, charsmax(g_path));
    add(g_path, charsmax(g_path), "/course_rounds.txt");
    g_rounds = read_count();
    register_srvcmd("course_rounds", "ShowRounds");
    register_logevent("RoundStarted", 2, "0=World triggered", "1=Round_Start");
}

public ShowRounds()
{
    server_print("[course] Rounds observed: %d", g_rounds);
    return PLUGIN_HANDLED;
}

public RoundStarted()
{
    if (g_rounds >= MAX_ROUNDS)
        return;

    g_rounds++;
    new stream = fopen(g_path, "w");
    if (!stream)
    {
        log_amx("[course] Could not open the counter file for writing.");
        return;
    }
    new written = fprintf(stream, "%d^n", g_rounds);
    fclose(stream);
    if (written <= 0)
        log_amx("[course] Could not write the counter file.");
}

stock read_count()
{
    new stream = fopen(g_path, "r");
    if (!stream)
        return 0;

    new line[16];
    new length = fgets(stream, line, charsmax(line));
    fclose(stream);
    trim(line);
    if (length <= 0 || !line[0] || strlen(line) > 4)
        return 0;
    for (new i = 0; line[i]; i++)
    {
        if (line[i] < '0' || line[i] > '9')
            return 0;
    }
    return str_to_num(line);
}
~~~

[Get the AMX Mod X data directory](../../reference/amxx/amxmisc/get_datadir/), not the game server's current working directory. Opening with `"r"` never creates the file; opening with `"w"` creates it or replaces its contents. [`fgets`](../../reference/amxx/file/fgets/) reads a bounded line, [`fprintf`](../../reference/amxx/file/fprintf/) writes the integer and newline, and [`fclose`](../../reference/amxx/file/fclose/) releases each successfully opened stream. The reader accepts up to four digits after trimming whitespace; an absent or invalid first line is treated as zero for this exercise.

**Common mistake:** Do not open with `"w"` just to check the file. It truncates the previous count before you read anything. This one-line teaching example rewrites a small file once per round; it is not crash-safe or suitable for a per-frame hook. It does not claim that a successful write is an atomic save.

## Check the result

1. [Compile and load](../amxx-first-plugin/) this version alone. On a fresh test directory, the first load reads zero; check before the first normal round starts.
2. With server logging enabled, start a normal round as in the log-event lesson. In the **server** console, run `course_rounds`. Compare its value to the single line in `course_rounds.txt` under the AMX Mod X data directory.
3. Change maps. Run `course_rounds` before another round starts and check that the saved count survives. Rename the file **with the test server stopped** and start again to test the missing-file behavior.

The next exercise switches from **remembering** a local value to **sending** a current value. It starts with a fresh in-memory counter, not a migration of this text file.

Next: [Check the round counter over HTTP](../amxx-course-rounds-http/).
