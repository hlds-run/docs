---
title: Compare client traffic with net_graph
description: Use the Counter-Strike 1.6 client overlay and a local A/B test to distinguish a traffic burst from a server frame stall or a rendering slowdown.
---

Use this guide when a plugin changes what players see or when an effect looks smooth on an empty test server but stutters during a match. You'll compare the same scene twice: once with the effect disabled and once with it enabled.

## 1. Pick a view on the client

Open the **CS 1.6 client console**, not the dedicated server console. Enter `net_graph 3` for the text summary. Try `net_graph 1` or `net_graph 2` for the visual history when comparing a short burst. Use `net_graph 0` to turn the overlay off. Keep the same mode for every measured run. Layout and details can differ between client builds; an [original CS 1.6 player report](https://github.com/ValveSoftware/halflife/issues/2026) also shows why you should check whether drawing the graph itself affects FPS on the client you're testing.

| What to watch | What it tells you |
| --- | --- |
| `in` and `out` | Traffic the client receives from and sends to the server, respectively. A burst in `in` is a lead, not a count of messages or entities. Compare the same fields and units on both runs. |
| Loss and choke | Missing updates and server-withheld updates are different signals. In [ReHLDS's send loop](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5251-L5267), failure of the network channel's send check increments choke instead of sending that update. Choke alone doesn't name a plugin or prove packets were dropped in transit. |
| FPS and latency | The displayed FPS is from **this client**, not the dedicated server. Watch for a client FPS dip even if traffic stays steady. Pair the overlay with an [independent server frame measurement](../goldsrc-measure-server-frame-stability/) before attributing a stall to network traffic. |

~~~mermaid
flowchart TD
  accTitle: Compare three signals around the same game effect
  A["Mark when the effect starts"] --> B["Client net_graph: traffic, loss, choke"]
  A --> C["Client FPS: rendering rate"]
  A --> D["Server sampler: frame interval and time"]
  B --> E["Compare the same window with the effect off and on"]
  C --> E
  D --> E
~~~

## 2. Compare one change at a time

1. Use a private test server and the same client build, map, player count, graphics settings, rate settings, viewing position, and camera angle. Warm both runs before recording. Do not start by loading a public server or spawning large batches.
2. Record a short quiet window, the same effect once, and the recovery. Repeat with the effect disabled (A) and enabled (B). Note the time it fired, the direction and size of any traffic change, whether loss or choke moved, and whether client FPS dipped. Alternate A and B over several trials rather than trusting one spike.
3. Repeat from a second known viewpoint where the effect isn't necessarily in the client's potentially visible set (PVS). Keep that position fixed for both runs. A difference between viewpoints is a clue, not proof: visibility and how much the client renders can both change.
4. If the burst follows the feature, count its outbound sends or entity creations at the source, using aggregated counters instead of logging every call. Compare those counts to the client recording and server frame samples over the same time window. A spike with stable server pacing, a longer server frame, and a drop in client FPS describe three different things; more than one can happen together.

:::note[Advanced: messages are not snapshots]
A gameplay notification, an engine playback event, a game user message, and entity state are not necessarily the same thing. See [events and message hooks](../../concepts/amxx-events-and-message-hooks/). In pinned ReHLDS, [visibility and the game DLL's full-pack callback](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L4862-L4919) decide what can go in a client's entity update. [Delta encoding](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L4566-L4606) compares that update against a prior client frame and can omit unchanged entity data. The overlay cannot identify an individual Pawn plugin, message name, or entity from the client traffic totals.

[`FM_AddToFullPack`](../../reference/amxx/fakemeta_const/enum-L398/#fm_addtofullpack) can run for every candidate entity examined while building a recipient's snapshot, even if the entity is excluded or no changed fields are written. Count calls across recipients whose snapshots are actually being built, not a fixed 32 players or one call per transmitted entity. If you need the hook, check cheap eligibility first and cache data that doesn't change per recipient; remove the hook if the effect doesn't need recipient-specific state.
:::

## 3. Read the result: server-side smoke

The [ServerSide SmokeNade plugin](https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/tree/d169de2b06dc0a4f62344c517dd895eb01a7f9d8) handles the smoke playback event. The [replacement branch](https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/blob/d169de2b06dc0a4f62344c517dd895eb01a7f9d8/cstrike/addons/amxmodx/scripting/Server-Side_SmokeNade.sma#L153-L184) adds server-side smoke in mode 1 while leaving the original event intact; in modes 2 and 3 it suppresses that event on the handled path, and mode 3 also creates the outer burst. The [author's counts](https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/blob/d169de2b06dc0a4f62344c517dd895eb01a7f9d8/cstrike/addons/amxmodx/scripting/Server-Side_SmokeNade.sma#L36-L45) are 17 entities per cloud for mode 1 with eight pieces, and 41 in mode 3 with ten pieces. Those are source estimates for the chosen configuration, **not** 17 or 41 packets, not a number each client must receive, and not measurements from this guide.

Try the stock effect (mode 0) against the default custom mode first. If you see more incoming data, the code gives you a hypothesis to test: some puffs can enter the client snapshot together, and their [scale and other visual properties change over time](https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/blob/d169de2b06dc0a4f62344c517dd895eb01a7f9d8/cstrike/addons/amxmodx/scripting/Server-Side_SmokeNade.sma#L253-L298). A separate possibility is that drawing more translucent sprites is expensive on that client. Track both before concluding that bandwidth caused the stutter. If reducing the number of pieces helps, also verify that the revised effect still covers the intended area in play.
