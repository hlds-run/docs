---
title: Guides
discussion: docs/guides
description: Solve a specific GoldSrc plugin development problem.
---

These how-to guides solve specific problems in a plugin you are already building. To learn from scratch, begin with [Tutorials](../tutorials/). For the underlying models, see [Concepts](../concepts/).

## Practical recipes

- [Compare HUD text in CS 1.6 and the browser preview](./goldsrc-compare-hud-text/) with matching in-game and browser captures.

- [Send a delayed AMX Mod X message to the right player](./amxx-player-session-state/) even if someone else takes the same slot.
- [Detect one button press](./amxx-detect-button-press/) without firing again while Use is held.
- [Drain a bounded Pawn work queue](./amxx-drain-a-bounded-work-queue/) for predictable batches, FIFO ordering, and explicit overflow.
- [Keep per-player timers separate](./amxx-player-task-ids/) and cancel one timer without touching another.
- [Read AMX Mod X cvars after configuration loads](./amxx-read-cvars-after-configs/) to initialize from the configured value.
- [Parse a quoted setting line](./amxx-parse-quoted-settings/) without accepting partial or invalid data.
- [Read a launch setting from the HLDS environment](./amxx-read-server-environment/) with EnvironmentVariables and a safe default.
- [Restrict an AMX Mod X console command to admins](./amxx-restrict-admin-commands/) and test effective access flags.
- [Find the entity under a player's crosshair](./amxx-find-entity-under-crosshair/) without treating a tunnel wall or a miss as a selectable entity.
- [Edit map entities with a ReHLDS .ent file](./rehlds-edit-map-entities/) and verify the override on the next map load.
- [Close and free a dynamic AMX Mod X menu](./amxx-menu-handle-lifetime/) on exit, timeout, replacement, or disconnect.
- [Check an HTTP health endpoint from an AMX Mod X plugin](./amxx-check-http-response/) and distinguish transport, HTTP, and payload failures.

- [Return a REST POST result to the right player](./amxx-easy-http-post-to-player/) with a synthetic JSON request and a session-safe callback.

- [Reuse a compiled regular expression](./amxx-reuse-compiled-regex/) without leaking the handle or validating truncated input.

- [Close files after reading them in AMX Mod X](./amxx-close-file-handles/) without leaking descriptors on an early return.

- [Store a round counter in SQLite](./amxx-sqlite-round-counter-crud/) and practice CRUD without a separate database server.
- [Pass a MySQL password through the server environment](./amxx-sqlx-password-from-environment/) rather than storing it in Pawn or a ConVar.

- [Release resources from AMX Mod X modules](./amxx-module-resource-cleanup/) without confusing owned handles and borrowed results.

### More AMX Mod X recipes

- [Audit keys in a Trie](./amxx-audit-trie-keys/): use a snapshot without treating the values as frozen.
- [Validate a map list](./amxx-validate-map-choices/): separate map name validity from your rotation policy.
- [Format into an overlapping buffer](./amxx-format-with-overlapping-buffers/): choose between format and formatex when input and output share memory.
- [Inspect loaded plugin metadata](./amxx-inspect-loaded-plugin-metadata/): distinguish the plugin binary, its embedded metadata, and current status.

## Server diagnostics

### Native crash diagnostics

Start with [what a crash dump can tell you](../concepts/goldsrc-native-crash-evidence/) to choose the right workflow.

- [Collect a Linux core dump](./goldsrc-collect-linux-core-dump/).
- [Read a Linux core in GDB](./goldsrc-read-gdb-backtrace/).
- [Reproduce a native failure under GDB](./goldsrc-debug-live-with-gdb/).
- [Inspect a Linux minidump](./goldsrc-read-linux-minidump/).
- [Collect and read a Windows minidump with WinDbg](./goldsrc-read-windows-minidump/).
- [Isolate a map-change crash](./goldsrc-isolate-map-change-crash/).

### Server visibility

- [Check whether Steam can find your ReHLDS server](./rehlds-check-steam-server-visibility/) with a direct A2S query and a Steam Web API lookup.

## Engine and Game DLL calls from Pawn

1. **Beginner:** [Make your first engine and Game DLL calls](../tutorials/amxx-first-engine-and-game-dll-calls/) and compare raw calls with stocks.
2. **Intermediate:** [Read Fakemeta and Ham results](./amxx-fakemeta-ham-returns/) without mistaking a status or a hook decision for the returned game value.
3. **Advanced:** [Trace a Fakemeta or Ham call into GoldSrc sources](./goldsrc-trace-fakemeta-ham-calls/), including ReGameDLL_CS and ReHLDS.
4. **Advanced:** [Keep FM_AddToFullPack cheap](./amxx-optimize-add-to-full-pack/) with bound ConVars, a viewer mask, and an idle hook that unregisters.

For entity **fields** rather than function calls, [replace hardcoded pdata offsets](./amxx-replace-pdata-offsets/) and [trace the field through gamedata](../concepts/amxx-fakemeta-entity-gamedata/).

## Vectors and angles

- [Turn toward a point by the shortest yaw](./amxx-shortest-yaw-turn/), including the wrap across 360°.
- [Select or place an object at the crosshair](./amxx-pick-or-place-at-crosshair/), including misses, walls and surface clearance.
- [Check whether a player-sized hull fits](./amxx-check-hull-clearance/) before choosing a placement point.
- [Slide a dragged object along a surface](./amxx-slide-along-hit-surface/) instead of stopping it on contact.
- [Choose the entity base class](./amxx-choose-entity-base-class/) before naming a custom marker or trigger.
- [Use local offsets and test view cones](./amxx-local-offsets-and-view-cones/) with a dot product.
- [Choose VecToAngles, AngleVectors, or MakeVectors](./goldsrc-choose-vector-angle-apis/) without confusing pitch or shared engine state.

## GoldSrc Metamod on Linux

- [Diagnose a Metamod plugin that does not load](./metamod-plugin-wont-load/) using the server log and the binary.

## Development tools and migration

- [Preview safe Pawn lint fixes in Playground](./amxx-preview-safe-lint-fixes-in-playground/) to inspect and undo a redundant cast fix.
- [Check Pawn format arguments in Playground](./amxx-check-format-arguments-in-playground/) when a log message compiles but is missing a value.
- [Use AMX Mod X compiler options](./amxx-use-compiler-options/) for repeatable builds with the right debug and warning settings.
- [Try AMX Mod X Pawn in the browser with Spider](./amxx-spider-online-compiler/) for a quick first compile.
- [Choose VS Code language support for AMX Mod X](./amxx-vscode-extensions/) without changing compilers.
- [Set up MrCatOff's AmxModX Language extension](./amxx-mrcatoff-extension/) and verify include discovery.
- [Build an AMX Mod X project with AMXXPack](./amxxpack-guide/) for repeatable project builds.
- [Prepare a clean AMXXPack release directory](./amxxpack-release-output/) with an explicit artifact allowlist.
- [Debug a Pawn plugin in VS Code with Garey27's debugger](./amxx-debugger-guide/) on an isolated test server.
- [Debug a GoldSrc plugin with GoldSrc Monitor](./goldsrc-monitor-plugin-debugging/) by comparing client observations with a server trace.
- [Port an AMX Mod X 1.8.2 plugin to 1.10](./amxx-migrate-182-to-110/) and verify its original behavior.

Look up exact declarations in the [API Reference](../reference/).
