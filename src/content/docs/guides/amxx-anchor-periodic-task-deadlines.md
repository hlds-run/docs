---
title: Keep an AMX Mod X sampler on its original schedule after a stall
description: Anchor periodic work to the map clock, coalesce missed ticks, and use deterministic frame traces to distinguish drift from catch-up.
---

Use this pattern when a GoldSrc plugin samples something whose **current** value is enough, such as a player count or a HUD input read. Keep the intended schedule across late frames, but don't backfill samples that were never observed. If each missed operation must happen, a latest-only sampler is the wrong pattern.

## Choose a late-frame policy first

- **Chain from completion:** `next = now + period` makes every late start move the next due time. It is often fine for simple rate limiting, but it doesn't preserve phase.
- **Standard repeating task:** The pinned [AMX Mod X task manager][scheduler] advances the scheduled deadline by the base period, not by the actual callback time. A late frame doesn't add permanent drift, but if the deadline remains overdue it can run again on a following frame. The manager walks its tasks from the [core StartFrame post hook][start-frame].
- **Anchor and skip:** Work against `origin + tick × period`. On a late callback, process one current sample for the latest due tick, count the older missed ticks, and rearm for the next future deadline.

These are game-time policies. The [game clock][clock] does not advance between ticks, and is not a stopwatch for wall-time profiling. A real server hitch does not necessarily advance map time by exactly its wall duration. The model below supplies an explicit gap in game time so you can test the policy, not reproduce a particular engine hitch.

## Reproduce the difference offline

Take frames every 150 ms, except for a gap from 9,000 to 15,750 ms. Start all three policies at the same origin, with a 2,000 ms period and the first tick due at 2,000 ms. The table shows actual callback times, not deadlines.

| Policy | First four callbacks (ms) | First three after the gap (ms) |
| --- | --- | --- |
| Chain from now | 2,100 → 4,200 → 6,300 → 8,400 | 15,750 → 17,850 → 19,950 |
| Standard repeat | 2,100 → 4,050 → 6,000 → 8,100 | 15,750 → 15,900 → 16,050 |
| Anchor and skip | 2,100 → 4,050 → 6,000 → 8,100 | 15,750 → 16,050 → 18,000 |

This is a deterministic clock example, not a server measurement. It omits the native timer's minimum-delay floor and floating-point rounding.

The chained schedule starts at 2,100 ms and drifts another 100 ms per tick before the gap. After the gap, the repeating task runs on consecutive simulated frames (15,750, 15,900, and 16,050 ms). The anchored policy processes just one sample at 15,750 ms for the 14,000 ms tick, drops the old 10,000 and 12,000 ms ticks, and returns to the original grid.

## Implement a one-shot sampler

Save as `anchored_sampler.sma`, compile, and load it using the [first-plugin tutorial][first]. The sample action is deliberately read-only. Check its counters with `docs_sample_stats` in the server console.

~~~pawn title="anchored_sampler.sma"
#include <amxmodx>
#include <amxmisc>

const TaskSample = 1;
const Float:Period = 2.0;
const Float:MinDelay = 0.1;
new Float:g_Origin;
new g_NextTick;

public stock const PluginName[] = "Anchored Sampler";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-anchor-periodic-task-deadlines/";
public stock const PluginDescription[] = "Schedule periodic work against absolute map-clock deadlines.";

public plugin_init()
{
    register_srvcmd("docs_sample_stats", "PrintStats");
}

new g_Sampled;
new g_Skipped;
new g_LastCount;

public plugin_cfg()
{
    g_Origin = get_gametime();
    g_NextTick = 1;
    ArmNext();
}

ArmNext()
{
    new Float:due = g_Origin + float(g_NextTick) * Period;
    new Float:delay = due - get_gametime();
    set_task_ex(delay > MinDelay ? delay : MinDelay, "Sample", TaskSample);
}

public Sample(taskId)
{
    if (taskId != TaskSample)
        return;

    new Float:now = get_gametime();
    new lastDue = floatround((now - g_Origin) / Period, floatround_floor);
    if (lastDue >= g_NextTick)
    {
        g_Skipped += lastDue - g_NextTick;
        g_Sampled++;
        g_LastCount = get_playersnum();
        g_NextTick = lastDue + 1;
    }

    ArmNext();
}

public PrintStats()
{
    server_print("samples=%d skipped=%d last_players=%d", g_Sampled, g_Skipped, g_LastCount);
    return PLUGIN_HANDLED;
}

public plugin_end()
{
    remove_task(TaskSample);
}
~~~

One [`set_task_ex`][task] remains pending at a time; the next one is armed inside the current callback as a one-shot, not a repeating task. A named ID makes teardown explicit. The new deadline is calculated from the original map-time anchor each time instead of adding to a rounded floating-point deadline. The example uses a two-second period and accounts for AMXX's 0.1-second minimum native delay. It checks the tick index again when the task runs, so a call before the logical next tick won't sample twice.

On a private server, run `docs_sample_stats` over several intervals and again after a map change. Verify the count advances without chat or log spam, and that your implementation treats a new map as a fresh schedule. The plugin initializes the origin on each load and removes its outstanding task during normal teardown; it does not persist work across maps. If your own plugin pauses only a feature, track whether the feature is active and choose explicitly whether to preserve the original phase or reset the anchor when re-enabling it. Don't infer pause or restart semantics from an unchanged game-time value alone. The Pawn example was compiled with AMX Mod X 1.10.0.5490; no live server stalls were induced.

Use [a frame-stability measurement][stability] to investigate why samples run late, and [named per-player timer ranges][task-ids] if you adapt the pattern to independent client schedules.

[first]: ../../tutorials/amxx-first-plugin/
[stability]: ../goldsrc-measure-server-frame-stability/
[task-ids]: ../amxx-player-task-ids/
[task]: ../../reference/amxx/amxmisc/set_task_ex/
[clock]: ../../reference/amxx/amxmodx/get_gametime/
[scheduler]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CTask.cpp#L99-L153
[start-frame]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L1351-L1360
