---
title: Concepts
description: Understand how GoldSrc servers, plugins, and their resources fit together.
---

These explanations describe why the system behaves the way it does. They are not setup procedures or an API catalog.

Start with the [AMX Mod X glossary](./amxx-glossary/) if a term in the docs is unfamiliar.

- [When bit operations are worth it in Pawn](./pawn-bit-operations-performance/), with bytecode comparisons on AMX Mod X 1.10.
- [Packed and unpacked Pawn strings](./pawn-packed-and-unpacked-strings/): decide when to pack a table and when to keep the default AMXX layout.
- [Understand vectors, angle units and radians](./goldsrc-vectors-and-angle-units/)
- [Why a sideways air strafe can add speed](./goldsrc-air-acceleration/).
- [How Grab plugins move a target along your aim](./amxx-grab-depth-and-movement/).
- [How third-person cameras shorten their boom near walls](./amxx-third-person-camera-collision/).
- [Why a Studio animation frame is not a model frame number](./goldsrc-studio-animation-time/).
- [Why Studio model bodygroups are not bit flags](./goldsrc-studio-bodygroups/).
- [ReGameDLL_CS entity classes and what to reuse](./regamedll-entity-classes/) with a [complete factory index](./regamedll-entity-factory-index/).
- [When to check the result of `create_entity`](./amxx-entity-creation-failure/).
- [GoldSrc server plugin layers](./goldsrc-server-plugin-layers/)
- [What a GoldSrc crash dump can tell you](./goldsrc-native-crash-evidence/): identify the failure and choose a debugger.
- [The history of Admin Mod, Metamod, AMX Mod, and AMX Mod X](./goldsrc-server-scripting-history/), from the first surviving packages to the 2004 fork.
- [Why rented servers once used an Engine Updater plugin](./goldsrc-engine-updater-history/).
- [Choose the native or scripting layer](./metamod-sdk-and-module-choices/)
- [How Fakemeta resolves entity fields from gamedata](./amxx-fakemeta-entity-gamedata/)
- [Follow a GoldSrc server call into Pawn](./goldsrc-call-path-into-pawn/)
- [How AddToFullPack changes what each player sees](./goldsrc-addtofullpack-per-viewer/), including when to exclude an entity and when to edit its outgoing state.
- [Effects flags, render fields, and per-viewer state](./amxx-render-effects-and-state/): choose between ReAPI, Fakemeta, Engine, and outgoing snapshot fields.
- [What AMX Mod X compilation produces](./amxx-compilation-pipeline/)
- [When Pawn passes a value, a reference, or a copy](./amxx-pawn-reference-vs-copy/), and [how a function returns a string](./pawn-string-returns/).
- [Use assertions to catch broken assumptions](./pawn-assertions/) and learn what stock AMXX keeps in each debug mode.
- [How AMXXPack connects source, compiler, and server](./amxxpack-build-and-runtime/).
- [Client slots, connections, and account identity](./amxx-client-identity/)
- [AMX Mod X forwards and lifecycle](./amxx-forward-lifecycle/)
- [How GoldSrc decides which map files to download](./goldsrc-map-resource-lists/), including the difference between resource declarations and FastDL.
- [Map startup and config timing](./amxx-map-config-lifecycle/)
- [Choose cvars or a separate configuration file](./amxx-cvars-or-config-files/)
- [Read cvars on demand or bind them](./amxx-cvar-reading-and-binding/)
- [What an AMX Mod X cvar pointer really is](./amxx-cvar-pointer-handles/), including why a zero value is not a missing handle.
- [Resource ownership and lifetime](./amxx-resource-ownership/)
- [Share live scalar state with xvars](./amxx-xvars/) and choose when to prefer a ConVar or a native.
- [Callbacks and deferred work](./goldsrc-callbacks-and-deferred-work/)
- [How AMX Mod X plugins control HLTV recording](./amxx-hltv-autorecord/), including the difference between proxy RCON and game-server queries.
- [What to store in nVault](./amxx-nvault-key-value/): learn key/value storage, journals, and how to encode records or arrays.
- [AMX Mod X events and message hooks](./amxx-events-and-message-hooks/)
- [How ChatAdditions filters voice by listener](./amxx-voice-routing-chatadditions/) without overriding the game’s normal restrictions.
- [How Map Manager Modular runs a vote](./amxx-map-manager-vote-pipeline/)
- [Time-window map lists](./amxx-map-manager-time-window-lists/) and [population-based rotation](./amxx-map-manager-online-checker/) in Map Manager Modular.
- [Map Manager Modular’s graphical vote](./amxx-map-manager-graphical-vote/) and [Box With Boxes’ world-space editor](./amxx-box-with-boxes-world-space-editor/).
- [How classic Blockmaker edits a map in game](./amxx-blockmaker-necro/) and [what newer Blockmaker editors change](./amxx-modern-blockmaker-editors/).
- Next21Team’s Kart Racing: [checkpoints](./next21-kart-racing-checkpoint-state/), [kart physics](./next21-kart-racing-physics/), and [camera and race panel](./next21-kart-racing-sprite-ui/).
- [Lifebar’s per-viewer sprites](./next21-lifebar-per-viewer-sprites/).
- [How Checkpoints edits and saves a map route](./next21-checkpoints-editor-persistence/).
- [How MapBalance changes map layouts between rounds](./amxx-mapbalance-round-layouts/), from the source published by Giferns.
- [How custom game weapons evolved](./goldsrc-custom-weapon-evolution/), [why WeaponList is not inventory](./goldsrc-weaponlist-inventory-hud/), and [how s1lent’s Snowball separates a display ID from the held item](./amxx-snowball-weapon-identity/).
- [Zombie Panic’s sprite crosshair](./hedgehog-fog-zombie-panic-sprite-crosshair/) and [world-space objective markers](./hedgehog-fog-zombie-panic-objective-markers/).
- [What AMX Mod X client signals can and cannot tell you](./amxx-client-signals-and-moderation/), based on Mistrick’s server tools.
- [How ReDeathmatch positions its ticket counters](./redeathmatch-tickets-hud-layout/)
- [Hedgehog Fog: entity lifecycle in Modding Kit](./hedgehog-fog-modding-kit-entity-lifecycle/) and [infection events in CS Zombie Panic](./hedgehog-fog-zombie-panic-infection-events/).
- [How the Modding Kit gives each particle effect a live emitter](./hedgehog-fog-particle-effect-lifecycle/).

## Read the source with a concrete question

- [Map Manager recent-map rules](./amxx-map-manager-recent-map-blocklist/): when recent maps drop out of a ballot and what happens if every candidate is blocked.
- [Map Manager RTV thresholds](./amxx-map-manager-rtv-threshold/): how the scheduler handles vote requests, rounding, and spectators.
- [Modding Kit typed events](./hedgehog-fog-custom-event-dispatch/): how named subscribers receive typed data and what nested dispatch preserves.
- [Modding Kit state instances](./hedgehog-fog-modding-kit-state-scope/): where shared state rules end and the lifetime of a single manager begins.
- [Modding Kit timed player effects](./hedgehog-fog-player-effect-lifetime/): how extension, expiry, death, and disconnect affect cleanup.
- [AMXX menu item identity](./amxx-menu-item-identity/): why displayed keyboard positions are not persistent actions.

## Tooling and languages

- [How Pawn Playground works](./amxx-how-pawn-playground-works/), from the local compiler worker to shareable workspace links.
- [Compare AMX Mod X 1.8.2, 1.8.3, 1.9 and 1.10](./amxx-version-comparison/), with a tested compiler matrix and a server upgrade checklist.
- [Choose tools for AMX Mod X development](./amxx-tooling-survey/)
- [What AMXX Nova Pawn Compiler changes](./amxx-nova-pawn-compiler/) and how to evaluate a development snapshot.
- [How AMX Mod X development tools evolved](./amxx-tooling-history/)
- [Develop AMX Mod X plugins with an AI assistant](./amxx-ai-assisted-workflow/)
- [GoldSrc plugin languages beyond Pawn](./goldsrc-alternative-plugin-languages/)

To learn by building, see [Tutorials](../tutorials/). To apply a pattern, see [Guides](../guides/).

## Further reading

- [Block Wallhack on Pawn](./block-wallhack/), an optional case study on per-player updates and testing.
