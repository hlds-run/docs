---
title: Half-Life Stocks compatibility and sources
description: Find the pinned community Pawn include for Half-Life Deathmatch and check which version and game data your plugin needs.
---

See the [generated declaration catalog](../hlstocks/hlstocks/) for the full selected API. Half-Life Stocks is a set of Pawn helpers for Half-Life Deathmatch, not a module bundled with [AMX Mod X 1.10.0.5490](../amxx/) and not the [Counter-Strike Game DLL API](../regamedll/). Plugins include it at compile time. The helpers deal with Half-Life gameplay state such as frags and deaths, reserve ammunition, team membership, spectator state, and weapons. The name `hlstocks.inc` alone does not tell you which revision a plugin was built against.

| Source | When to use it |
| --- | --- |
| [Read hlstocks.inc 2.4 in AG Mod X][pinned] | Inspect the exact version described on this page. The header records the transition from Kord's earlier include to rtxa's updates, including the rename to `hlstocks.inc`. |
| [KORD_12.7's original Half-Life Stocks thread][original] | Read the original 1.1 release discussion and reports about differences between Half-Life Game DLL builds and mods. It is not the 2.4 source. |

## Selected symbols in 2.4

| Area | Upstream symbols | What to check |
| --- | --- | --- |
| Scoreboard | [`hl_get_user_deaths`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L116), [`hl_set_user_score`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L142) | Read the deaths counter or set frags and deaths together. The combined setter also broadcasts a scoreboard update when the message is available. |
| Ammunition | [`hl_get_user_bpammo`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L177), [`hl_get_weapon_ammo`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L411) | Choose the player’s reserve for a weapon type or the clip on one weapon entity. They are different values. |
| Teams and spectators | [`hl_get_user_team`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L242), [`hl_set_user_spectator`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L541) | Read team membership or change spectator state. These helpers target Half-Life rather than Counter-Strike team semantics. |
| Weapon entities | [`hl_get_user_weapon_ent`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L404), [`hl_remove_wbox`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L463) | Find the active weapon entity or schedule a dropped weapon box and its contents for removal. A player slot and a weapon entity are not interchangeable. |
| Team and inventory limits | [`HL_MAX_TEAMS`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L59), [`HL_MAX_WEAPON_SLOTS`](https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc#L62) | Inspect the limits used by this include. The team limit accounts for the scoreboard; do not treat it as a universal server limit. |

## Public team helpers and internal stocks

The older reference listed `__count_teams`, `__explode_teamlist`, `__get_team_index`, `__get_team_index__`, and `__get_user_team` alongside the public stocks. They are implementation details of the pinned include, not public catalog entries. Use [`hl_get_user_team`](../hlstocks/hlstocks/hl_get_user_team/) and [`hl_set_user_team`](../hlstocks/hlstocks/hl_set_user_team/) for player team operations. In particular, `__get_user_team` skips the spectator check that the public getter performs, so the two are not interchangeable. The [pinned source][pinned] is available for maintaining older code.

## Check your target before using a stock

- **AMX Mod X version:** the 2.4 header states AMX Mod X 1.9 or newer. It includes [Fakemeta](../amxx/fakemeta/) and [Ham Sandwich](../amxx/hamsandwich/). The older code discussed in the original thread used hard-coded offsets; 2.4 relies on named game-data entries for parts of its player-state access.
- **Game and Game DLL:** check the support and game data for the exact Half-Life mod and build you run. Successful compilation verifies the Pawn declarations, not the Game DLL fields and functions available on a server. Try the specific helper on a private server before using it in a live game.
- **State and display:** scoreboard helpers can update both server-side state and what clients see. When checking a change to frags or deaths, compare the state and the scoreboard separately rather than assuming one proves the other.

This is a handwritten selection, not a complete API catalog. HLDS.run Docs generates a declaration index but does not mirror the include or host a source viewer for it. Open the pinned upstream file to inspect the available stocks, constants and implementation.

[pinned]: https://github.com/rtxa/agmodx/blob/08bbd317fdea7ab52478e53d28c2f5b20e2cf1af/valve/addons/amxmodx/scripting/include/hlstocks.inc
[original]: https://forums.alliedmods.net/showthread.php?t=132825
