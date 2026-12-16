---
title: "Block Wallhack as a replication filter"
description: "Distinguish authoritative game state, per-recipient entity snapshots, audio delivery, and optional plugin integrations."
---

Block Wallhack's central architectural choice was to decide what the server sends, not what the client draws. The [author's announcement](https://forums.alliedmods.net/showthread.php?p=905038#post905038) describes omitting entity updates based on server-side visibility. The [per-viewer AddToFullPack explanation](../goldsrc-addtofullpack-per-viewer/) follows the game callback that considers a particular entity for a particular receiver. It is not a switch for hiding an entity globally.

~~~mermaid
flowchart LR
    accTitle: Separate outputs of a GoldSrc simulation
    accDescr: Entity snapshots, audio, and operator metadata take separate paths. A decision about one output does not establish a result for the others.
    Sim["Authoritative simulation"] --> State["Per-recipient snapshot"]
    Sim --> Audio["Audio event delivery"]
    Update["Version metadata"] --> Notice["Operator notice"]
~~~

| Stage | Responsibility | Question to test |
| --- | --- | --- |
| Simulation | Entities exist, move, animate, collide, and emit events. | Does changing replication leave authoritative state intact? |
| Candidate selection | Spatial and game rules decide which state can enter the packet. The potentially visible set is not final line of sight. | Does the filter preserve the engine's exclusions and special cases? |
| Per-recipient policy | Decide whether to suppress a candidate for this recipient. | Can two recipients get different decisions without changing each other's view? |
| Presentation | The client renders the states it has and reconstructs motion between updates. | Does the next valid update arrive early enough for ordinary play? |

The observing player and the entity used for their view need not be the same. Custom viewpoints, spectators, and HLTV deserve separate cases. The original post describes a version-dependent camera notification bridge, and the [v2.0 announcement](https://forums.alliedmods.net/archive/index.php/t-100886.html) records an HLTV visibility fix. These do not prove compatibility for modern camera plugins.

Visibility itself is an approximation. [Exolent[jNr]](https://forums.alliedmods.net/showthread.php?p=905039#post905039) identified the geometry problem in the first reply. [joaquimandrade](https://forums.alliedmods.net/showthread.php?p=905364#post905364) distinguished the model from its collision hull. An architecture based on an approximation needs an explicit policy for uncertainty. An unintended disappearance for an ordinary client is a defect even if a more aggressive policy withholds more data.

An entity snapshot is only one output channel. The historical project treated sound as a separate subsystem and its changelog records later work on weapon and entity audio. Check that normal sounds occur exactly once for intended listeners and that unrelated ambient audio remains unchanged. Update checks form a third boundary: a slow or unreachable metadata server must never determine whether a client's normal gameplay update is delivered.

Use the frame callback to consume an already valid input snapshot and produce a narrow decision for one receiver. Update sampled state at the hook that owns it, and invalidate it on map or connection change. Keep I/O, configuration reloads, publication checks, and diagnostics out of the per-recipient path. This is general GoldSrc plugin design, not a promise about the exact ordering of every historical source revision.

## Cache inputs, not a global visibility decision

A player's team or session generation can be read once when it changes. Whether a target is visible depends on both sender-side entity state and the receiving client's viewpoint. If you reuse results, key them by both recipient and entity, and invalidate them when the relevant state changes. A player slot alone is not a session identifier: after disconnect and reconnect, the new occupant must not inherit the previous result. See the [player identity guide](../amxx-client-identity/) for the general lifetime rule.

Benchmark on the same map with the same clients and plugin stack. Record calls per frame and p95 frame time with the filter off and on, then repeat with caching as the only change. Count missed update cases separately: lower frame time is not a win if the filter hides things ordinary players should see.

## The three pieces in v8

| File named in the thread | Responsibility | Dependency evidence |
| --- | --- | --- |
| `trblock.amxx` | Transmission filtering: decide whether game entities belong in a receiving client's view of the world. | JusTGo identifies EngineX for TRW; utaker reports an unknown `trace_texture` native on one stack. Stock Engine is not evidence that the required provider was present. |
| `snblock.amxx` | Sound-related filtering. This is separate from omitting a model or its state. | JusTGo identifies Orpheu for SND; the discussion contains reports of signature resolution at startup, which is a separate phase from linking the plugin. |
| `bwversion.amxx` | Check whether a newer version is advertised. This is operational metadata, not filtering. | An optional component in the thread; the separate tutorial describes a version-checking example, not automated installation of a binary. |

These are historical dependencies from the [package discussion](https://forums.alliedmods.net/showthread.php?p=2362107#post2362107), not guarantees for today’s server builds. See the [staging guide](../../guides/block-wallhack-staging/) for validation.

Back to the [case study](../block-wallhack/).
