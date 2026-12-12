---
title: Record round statistics without stalling play
description: Accumulate match counters on the game thread, then flush bounded snapshots with threaded SQL and protect against queue overload.
---

Goal: record completed rounds even when the database responds slowly, without adding blocking I/O to player callbacks. This pattern is inspired by the project maintainer's experience with competitive modes at FASTCUP, not a reproduction of production code. End of round is a convenient **snapshot boundary**: the outcome is known and the server can hand work off. It is not a guarantee of spare time; the next frame and round still need to run.

## 1. Count while the round is live

Prefer gameplay events that actually change the statistic. For example, count deaths when you receive [`DeathMsg`](../../reference/game-messages/#deathmsg), not by checking every player's state in a think hook. See the [DeathMsg tutorial](../../tutorials/amxx-count-death-messages/). If a feature genuinely needs a hot hook, update a flag or counter in a fixed-size structure. Do not query the database, render a report, or print to the console on every call. Read [what blocks a server frame](../../concepts/goldsrc-server-frame-budget/) before deciding where to put CPU work.

## 2. At round end, make a small immutable snapshot

Use the authoritative result for your mode. On ReGameDLL_CS with ReAPI, look at [`RegisterHookChain`](../../reference/reapi/reapi/RegisterHookChain/) and [`RG_RoundEnd`](../../reference/reapi/reapi_gamedll_const/GamedllFunc/#rg_roundend); if your own mode declares the result elsewhere, capture it there. Decide which restarts, abandoned rounds, and warm-ups count. Make finalization safe to invoke twice by recording a unique match/round key. Keep a bounded list of participant identifiers and integer counters, not a log of every command.

Copy the values; do not keep references to mutable live counters. Use stable match and participant identifiers for storage. If you also need to tell a still-connected player about the result, carry their connection identity separately; do not send to a saved player slot. See [checking player session state in deferred callbacks](../amxx-player-session-state/).

~~~mermaid
sequenceDiagram
    accTitle: The game keeps running while SQL writes a round snapshot
    participant Game as Game thread
    participant Queue as Bounded queue
    participant SQL as SQL worker
    Game->>Game: Update counters during play
    Game->>Queue: Copy counts and round key on round end
    Game->>Queue: Take one snapshot when no write is pending
    Queue-->>Game: Return the pending snapshot
    Game->>SQL: Queue threaded write
    Game->>Game: Continue processing frames and rounds
    SQL-->>Game: Completion in a game-thread callback
    alt Success
        Game->>Queue: Acknowledge this snapshot
    else Failure
        Game->>Queue: Keep pending for bounded retry
    end
~~~

## 3. Bound the queue and database work

For one match server, start with one write in flight, a maximum queue length, and at most one bounded batch per dispatch. Choose numbers from testing, not from a fixed frame rate. Keep a request pending until success is acknowledged. On failure, retry with backoff and an idempotency key (for example a unique constraint on server/match/round), so a timeout after commit cannot create a duplicate record. When the queue reaches its limit, make the behavior explicit: drop **optional telemetry** with a counter, but preserve authoritative results via an acknowledged durable service or expose the persistence failure to operators. An in-memory queue is not crash-safe or map-change-safe.

Use [`SQL_ThreadQuery`](../../reference/amxx/sqlx/SQL_ThreadQuery/) for the write. It moves connection and query work off the game thread, not SQL formatting before the native call or work in the Pawn completion handler. The [pinned MySQL implementation copies callback data when enqueuing](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/mysqlx/threading.cpp#L93-L103) and [drains ready completions from a StartFrame hook](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/mysqlx/threading.cpp#L334-L359). It does not keep an arbitrary plugin handle alive. Follow the [callback handle lifetime notes](../../reference/amxx/sqlx/SQL_ThreadQuery/) and don't free the callback's query handle. If you use DB-backed configuration, refresh a small cache in advance instead of rereading it in every round or command.

This is control flow, not a ready-to-compile plugin. Final row composition, escaping, durability, and result format belong to your storage adapter.

~~~text
on match statistic: update one live counter
on accepted round end:
    if this match/round key already finalized: return
    snapshot = copy only the fields needed for one bounded write
    enqueue snapshot, or apply the explicit queue-full policy
on later dispatch, if nothing is in flight and retry time has arrived:
    submit one snapshot via the worker API
on completion:
    if success: acknowledge this exact snapshot key
    otherwise: keep it pending and set the next permitted retry time
~~~

:::caution[Don't hide a synchronous fallback]
Don't run a synchronous query when the worker or database fails. It makes the outage more visible to everyone playing. Cap retries or backoff, aggregate errors, and invalidate map-specific presentation updates once the map changes.
:::

## 4. Verify slow and bursty paths

On a test server, run a normal round, then simulate a slow or unavailable database. Verify that outstanding requests stay bounded, retries do not duplicate results, and enough information remains to diagnose lost writes. Force a map change while a request is pending. Reconnect a client into a reused slot and verify the old completion doesn't update that client. Test a boundary burst: several results becoming ready together must not turn into a single giant parse or write. [Compare the tails of frame intervals](../goldsrc-measure-server-frame-stability/) during live play and around round transitions, not only average server FPS.
