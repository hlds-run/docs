---
title: What blocks a GoldSrc server frame?
description: Follow a ReHLDS server frame, understand the cost of hot hooks, and separate game-thread callbacks from background work.
---

A server frame is one pass of the game server's main loop. If a synchronous plugin callback takes 40 ms to return, the work behind it waits. Input processing, world simulation, or outgoing updates may run later even if the network is healthy. This is a timing problem, not necessarily a higher network ping or a permanent loss of synchronization.

The useful parallel is [Node.js's guide to keeping callbacks short](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop): a slow callback can delay work for unrelated clients. GoldSrc does **not** run the phases of Node.js's event loop. The engine owns the frame and invokes the game and plugins at specific points on the same thread. See [the full call path into Pawn](../goldsrc-call-path-into-pawn/) for the Metamod, Fakemeta, and HamSandwich boundaries.

## What runs in a frame?

This simplified view follows [ReHLDS 3.15.0.896's server frame](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L8117-L8142). Read it as consecutive work on one thread, not separate queues. Stock Valve binaries and other game DLLs need not behave identically.

~~~mermaid
flowchart TD
  accTitle: Work on the ReHLDS server thread
  A["Read packets"] --> B["Run received player commands"]
  B --> C{"Simulating?"}
  C -->|Yes| D["World physics: StartFrame, then world entities"]
  D --> E["Check timeouts and send client updates"]
  C -->|No| E
~~~

| Hook | What makes it hot | Keep here |
| --- | --- | --- |
| [`FM_CmdStart`](../../reference/amxx/fakemeta_const/enum-L398/#fm_cmdstart) | Called while [processing an individual user command](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_user.cpp#L798-L822). One packet can carry several commands; the engine can also split a command. | Inspect the command, compare a cached value, update a counter. |
| [`FM_PlayerPreThink`](../../reference/amxx/fakemeta_const/enum-L398/#fm_playerprethink) and [`FM_PlayerPostThink`](../../reference/amxx/fakemeta_const/enum-L398/#fm_playerpostthink) | Part of [player command processing](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_user.cpp#L659-L668). Post-think is [near the end of the command](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_user.cpp#L1074-L1082), not the frame. Neither guarantees one invocation per player per frame. | Work that must inspect or change the current player or command immediately. |
| [`FM_StartFrame`](../../reference/amxx/fakemeta_const/enum-L398/#fm_startframe) | The engine calls it [at the beginning of a world-physics pass](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_phys.cpp#L1472-L1495), not after sending updates. | A cheap time-gated check or a small, bounded batch. |

At 0.15 ms each, 32 calls cost 4.8 ms before the engine or other plugins do any work. A hypothetical server starting 100 frames per second has a 10 ms interval. That's the whole server's interval, not one plugin's budget. Use observed callback counts and frame times, not a fixed multiplier or universal FPS target.

## AddToFullPack: the cost multiplies by recipient

[`FM_AddToFullPack`](../../reference/amxx/fakemeta_const/enum-L398/#fm_addtofullpack) runs during construction of an entity snapshot for a **particular recipient**. In the [pinned ReHLDS implementation](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L4858-L4919), the server walks eligible player slots and other entity candidates for that recipient. Build options and packet capacity affect which candidates reach the hook. [Not every client gets a snapshot every server frame](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5227-L5267), and a callback does not prove that the entity was transmitted or that the packet arrived. Do not equate 32 players with 32 calls.

For illustration only: 20 snapshots built in a frame × 80 candidates reaching the hook per snapshot is 1,600 calls. Even 5 microseconds per call adds up to 8 ms. An extra filesystem read, lookup with unpredictable cost, or per-call log is a poor fit at that scale.

~~~mermaid
flowchart TD
  A["Snapshot due for a client"] --> B["Walk player and entity candidates"]
  B --> C["AddToFullPack may run per candidate"]
  C --> D["Keep included state and encode changes"]
  D --> E["Repeat for the next eligible recipient"]
~~~

Prefer removing the hook if the effect is identical for everyone and can be set once when an entity changes. If you genuinely need per-client state, return early for irrelevant entities and recipients. Build or refresh lookup tables on the events that change them; invalidate player state on reconnect and clear entity entries when the index is reused. Bind a console variable with [`bind_pcvar_num`](../../reference/amxx/cvars/bind_pcvar_num/) instead of rereading it on every candidate; see [when to read or bind a ConVar](../amxx-cvar-reading-and-binding/). Don't invent a cache without deciding who updates it and when it expires.

## Later is not the same as off-thread

- [`set_task`](../../reference/amxx/amxmodx/set_task/) can move work out of a hot hook or stagger it across frames. The Pawn callback still runs on the game thread. One giant task just shifts the stall.
- [`SQL_ThreadQuery`](../../reference/amxx/sqlx/SQL_ThreadQuery/) and [`ezhttp_get`](../../reference/amxxeasyhttp/easy_http/ezhttp_get/) keep the main thread from waiting on external I/O. Their Pawn completion handlers still need time on the game thread. Bounded results and short callbacks matter.
- CPU-heavy work is a separate problem. Compute incrementally, cache what changes rarely, or split it into chunks with a strict limit per tick. Sending an async request does not move your own Pawn code to a worker.

Continue with [callbacks and deferred work](../goldsrc-callbacks-and-deferred-work/), [recording round statistics](../../guides/amxx-flush-round-stats/), [caching hot-hook inputs](../../guides/amxx-cache-hot-hook-inputs/), [measuring frame stability](../../guides/goldsrc-measure-server-frame-stability/), or [comparing client traffic](../../guides/goldsrc-compare-client-traffic/).
