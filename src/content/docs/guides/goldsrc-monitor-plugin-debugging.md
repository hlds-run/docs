---
title: Debug a GoldSrc plugin with GoldSrc Monitor
description: Compare what the client sees with a one-shot server trace to diagnose wrong entity selection, model placement, and brush clearance.
---

Say your plugin picks the wrong prop under the crosshair, or places a marker halfway into a wall. Start by collecting two observations: **what the client can see** and **what the server trace actually hit**. [GoldSrc Monitor][forum], by **SNMetamorph**, gives you a client-side overlay for the first observation. Your own plugin log is the second. Keeping those roles separate is what makes the comparison useful.

## Set up a private test

Use an isolated local test map and a client installation you control. If other people are present, get their agreement and use only an explicitly authorized test session. Do not run GoldSrc Monitor on public or anti-cheat-protected servers; the author warns about VAC. This guide starts with a working local overlay and does not cover loading it into the game or changing any protection settings.

Check the [author’s compatibility note][forum] first. It warns that the default Steam engine builds after the November 2023 update changed rendering behavior and are not supported by the overlay described there. The author points Half-Life users to the official `steam_legacy` branch as a compatibility option; do not assume that applies to every GoldSrc mod. The [project repository][repo] also names Xash3D FWGS. Verify the exact game, engine build, renderer and Monitor version in your lab, rather than treating the engine name alone as proof of support.

The commands below are checked against [commit `486a407`][snapshot], whose source identifies itself as 3.2. The [GitHub 3.0 tag][tag] is a different snapshot. The upstream [README][build] points to the author’s distribution and lists Visual Studio/CMake and dependencies for source builds; its [presets][presets] are Windows-specific. GoldSrc Monitor is not installed as an AMX Mod X plugin. You only need AMXX on your separate test server if you want to run the optional Pawn probe below. The commands were checked against source, and the optional Pawn probe was compiled with AMX Mod X 1.10.0.5490. Neither was run in-game for this guide.

## Pick the mode that answers your question

Enter these commands in the **client** console after starting the local test map.

| Command | What it helps answer |
| --- | --- |
| `gsm_mode 0` | What are my local movement and view values right now? This is a useful baseline before changing anything. |
| `gsm_mode 1` | Did the movement change I expected actually change the displayed speed? This is client-side evidence, not a server benchmark. |
| `gsm_mode 2` | Which client-known entity is under my crosshair, and what model, sequence, frame or body value is it showing? `V` toggles a lock on the current match. |
| `gsm_mode 3` | How far apart are two points I can aim at? Left click sets A, right click sets B, and pressing the middle mouse button traces in both directions along the hit face’s normal. `V` cycles the snap mode. Confirm that the reported snap mode is the one you want. |
| `gsm_mode 4` | Which visible BSP face is this? Read its brush model and surface texture; `V` prints the texture and sampled color to your client console. |

[Author’s command overview][forum], [command registration][commands], [mode definitions][modes], [measurement controls][measure], [face controls][faces]

![Diagnostic diagram: aim at one target, then compare the client’s selected entity or face with a server log that names its own trace inputs and result.](../../../assets/goldsrc-monitor-client-server-probe.svg)

## Diagnose a wrong crosshair selection

1. Put a known model or brush entity in the open on a local map. If it is your own custom entity, record its server index, classname and model at creation. Start with one target in front of a plain wall.
2. Run `gsm_mode 2`, aim at the target, and record the selected index. Press `V` while the match is present to inspect it without needing to hold the crosshair on it. Unlock before changing targets. Capture which model and bodygroup the client displayed; do not read a bodygroup number as a server-side model setting without checking the plugin that sends it.
3. At the same spot and aim angle, log the actual selection trace in your plugin. Record the start, requested end, trace fraction, hit index, and hit point. Also log the hit's classname if there is a positive, valid server entity index. Do not replace your plugin's server trace with the overlay's answer.
4. Add a second prop in front of the first, then repeat against a plain world wall without an entity. If the results disagree, compare eye origin, angle, trace shape, distance and flags first. If the plugin has a maximum selection range, put the target just beyond it. The overlay may still identify a target on its own longer trace, while your plugin correctly stops short.

Mode 2 first tries a client prediction trace. Depending on the result, it can also test bounding boxes of candidates from the client’s visible, physical and movement entity lists. Reported `Classname` and `Targetname` can come from the tool's entity description dictionary, not from a fresh read of a Pawn-owned server object. Visible, selectable, and solid are different facts. A server-only marker or an entity not represented to this viewer may have no useful client match. And a client box hit is not necessarily the same point as a server brush or hull hit. [Mode 2 selection][entity-trace], [fields][entity-fields], [client trace implementation][trace]

### Optional: a one-shot server baseline

If you have not hooked your own plugin’s selection routine yet, save the following as `monitor_trace_probe.sma` and load it **only on your private test server**. Run `monitor_trace_probe` in the living player's console. The response is written to the **server** console once per invocation. This probe uses a 1,024-unit line with the player ignored, not a placement hull; keep it separate from the trace your plugin actually uses.

```pawn title="monitor_trace_probe.sma"
#include <amxmodx>
#include <fakemeta>
#include <xs>

const Float:PROBE_DISTANCE = 1024.0;

public stock const PluginName[] = "Monitor trace probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/goldsrc-monitor-plugin-debugging/";
public stock const PluginDescription[] = "Log a one-shot trace for comparison with a GoldSrc Monitor view.";

public plugin_init()
{
    register_clcmd("monitor_trace_probe", "CommandProbe");
}

public CommandProbe(id)
{
    if (!is_user_alive(id))
        return PLUGIN_HANDLED;

    new Float:eye[3], Float:viewOffset[3], Float:angles[3];
    new Float:direction[3], Float:goal[3], Float:hitPoint[3], Float:fraction;

    pev(id, pev_origin, eye);
    pev(id, pev_view_ofs, viewOffset);
    xs_vec_add(eye, viewOffset, eye);
    pev(id, pev_v_angle, angles);
    angle_vector(angles, ANGLEVECTOR_FORWARD, direction);
    xs_vec_add_scaled(eye, direction, PROBE_DISTANCE, goal);

    new trace = create_tr2();
    engfunc(EngFunc_TraceLine, eye, goal, DONT_IGNORE_MONSTERS, id, trace);
    get_tr2(trace, TR_flFraction, fraction);
    get_tr2(trace, TR_vecEndPos, hitPoint);
    new hit = get_tr2(trace, TR_pHit);
    new startSolid = get_tr2(trace, TR_StartSolid);
    free_tr2(trace);

    server_print("[probe] eye %.1f %.1f %.1f | goal %.1f %.1f %.1f",
        eye[0], eye[1], eye[2], goal[0], goal[1], goal[2]);
    server_print("[probe] fraction %.3f | hit %d | startSolid %d | end %.1f %.1f %.1f",
        fraction, hit, startSolid, hitPoint[0], hitPoint[1], hitPoint[2]);
    return PLUGIN_HANDLED;
}
```

Compare the trace end, not just the entity number. For example, a wall can stop the ray before the requested end without giving you a selectable positive index; use the fraction and start-solid flag before interpreting `TR_pHit`. If you need a gameplay feature that places an object at the resulting point, follow the [aim-placement guide](../amxx-pick-or-place-at-crosshair/) and validate clearance separately.

## Check a brush or placement distance

Switch to `gsm_mode 4` and aim at the floor, then the edge you keep missing. Read the texture/model display to identify the surface. If you have been tracing from the wrong eye offset, two adjacent faces may make it look like the plugin randomly picks the wrong surface. Use the same view position and record which face you expected.

Switch to `gsm_mode 3` and measure between two points on a flat wall with free snap mode. For example, pick two markings with an expected separation of 64 units and compare the reported distance to the intended offset. Then try the actual doorway or ledge. For a test perpendicular to a face, aim somewhere unambiguous before using the middle-button normal measurement; this samples the surfaces the traces reach, not a guarantee of how an object would fit. In measurement mode those mouse events are consumed by the tool. Switch back to another mode before testing normal attack or secondary actions. [Input handling][measure]

To answer “will my player or solid prop fit here?”, run a [server-side hull clearance check](../amxx-check-hull-clearance/) with the correct center and hull for the object. A texture report identifies a rendered face, and a measured distance gives you numbers for designing the object. Neither proves collision clearance or that the entity stays in place after physics runs.

## Separate movement evidence from server performance

For a movement change, start on level ground, move in a straight line, and compare the displayed speed and player values with a one-shot server sample. The tool can use predicted client movement for local origin and velocity. Timing, interpolation and prediction mean the values need not agree sample-for-sample, even if the feature works. Use the same build and controlled starting positions when you compare runs. [Local player data selection][player]

If slowing down helps you observe motion in your **local listen server or single-player** session, the author documents `gsm_timescale 0.5`; restore it with `gsm_timescale 1`. The command checks for a locally available server module. Slowed time is an observation aid, not evidence about real-time plugin cost. For that, use [server frame measurements](../goldsrc-measure-server-frame-stability/) at normal timescale and realistic load.

Keep the reproduction small enough to share: the engine and Monitor versions, map, named target, which client mode you used, one server trace result, and what changes when you disable the feature. This usually gives a maintainer more to act on than either an overlay screenshot or a long log by itself.

[forum]: https://hlds.run/resources/201/
[repo]: https://github.com/SNMetamorph/goldsrc-monitor
[snapshot]: https://github.com/SNMetamorph/goldsrc-monitor/commit/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84
[tag]: https://github.com/SNMetamorph/goldsrc-monitor/releases/tag/version-3.0
[build]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/README.md#building
[presets]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/CMakePresets.json
[commands]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/application.cpp#L206-L219
[modes]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/display_mode.h#L18-L26
[measure]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/displaymode_measurement.cpp#L109-L146
[faces]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/displaymode_facereport.cpp#L104-L142
[entity-trace]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/displaymode_entityreport.cpp#L121-L181
[entity-fields]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/displaymode_entityreport.cpp#L241-L282
[trace]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/utils.cpp#L359-L381
[player]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/local_player.cpp#L25-L98
