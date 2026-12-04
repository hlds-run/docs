---
title: How Next21Team’s Lifebar shows one sprite differently to each viewer
description: Follow Psycrow’s AMX Mod X Lifebar from player attachment and health updates to per-recipient rendering, with the spectator and default-setting caveats.
---

A health bar above a Counter-Strike player has two jobs: **follow the player and represent their health**, then **decide who should see it**. Psycrow’s [Lifebar 1.1][project], published by the [Next21Team community][team], does not create one sprite for each pair of players. It creates one attached sprite per player and, when viewer filtering is enabled, changes how that sprite is drawn in each recipient’s snapshot.

This walkthrough follows [the upstream source and author credit][credit] at commit `7bb0cdb`. It is not a claim about every renderer or a live-game test. The [upstream README][readme] has the project’s own preview. The [Kart Racing case study](../next21-kart-racing-checkpoint-state/) covers a different Next21Team design: separating movement and recovery from race progress.

## One sprite follows one player

[At precache][load], the plugin loads the configured sprite assets. On [`client_putinserver`](../../reference/amxx/amxmodx/client_putinserver/), [it creates an `env_sprite`][attach], gives it `MOVETYPE_FOLLOW` and sets its attachment target to the player. The engine handles the attachment; the plugin does not repeatedly set an XYZ position from a movement callback. The sprite starts hidden. [On spawn][spawn] the plugin records that the player is alive, assigns their team’s model when available, reveals the sprite and refreshes the health frame. Death hides the sprite for everyone. [On disconnect][disconnect], the plugin marks the sprite for removal and clears the slot’s saved index so a later occupant does not inherit it.

The frame is not a freshly generated image. The [bundled default sprite][sprite] has 100 frames in its file header, with dimensions of 256×24. [The health handler][health] reads the player’s health, caps it at the configured maximum and converts the percentage into a frame offset. With maximum health set to 100, a health value of 100 selects frame 99 and 50 selects frame 49. The source refreshes the frame on the `Health` event and once on spawn, rather than calculating it for every viewer.

For a new implementation, validate that the configured maximum is positive and bound the final frame to the asset’s valid range. This pinned handler only caps health at the upper end; it does not clamp the computed frame to zero or guard a zero maximum.

## A world entity and its outgoing state are different things

Setting a global no-draw flag makes sense when **the target dies**: nobody should see that target’s bar. It is the wrong tool for team visibility. An ally and an enemy can receive snapshots in the same server frame. If a callback toggles the entity’s global flag while processing each host, the recipient-specific decision leaks into shared state.

The [post-snapshot hook][recipient] takes a different approach:

1. Verify that this is a valid entity. Read its attachment target, then compare the entity index with the Lifebar index stored for that target. An arbitrary attached sprite is not necessarily a health bar.
2. Compare the **viewer’s** cached team with the **target’s** team, and check the viewer’s cached alive flag. [The `TeamInfo` handler][teaminfo] refreshes the team cache; spawn and death update alive state.
3. For a viewer who should not see the bar, write the no-draw flag into that viewer’s outgoing entity state through [`set_es`](../../reference/amxx/fakemeta/set_es/). The server-side sprite stays attached and its shared health frame does not change.

~~~mermaid
flowchart TD
  accTitle: One attached Lifebar sprite and two recipient-specific rendering decisions
  A["Target player’s health changes"] --> B["Update frame on one attached sprite"]
  B --> C["Snapshot for an eligible recipient"]
  B --> D["Snapshot for a filtered recipient"]
  C --> E["Leave sprite state visible"]
  D --> F["Set no-draw in this outgoing state only"]
~~~

This is a rendering decision, not an instruction to omit the entity from the packet. Do not treat it as a guarantee that a client cannot receive the health frame. If the requirement is to avoid exposing the state at all, verify where the engine or Game DLL excludes entities before sending a snapshot. See [events and message hooks](../amxx-events-and-message-hooks/) for the difference between updating a cache and changing data destined for one recipient.

## Read the viewer options literally

| Setting | Meaning in this implementation |
| --- | --- |
| `lifebar_team=1` | Allow matching cached teams. |
| `lifebar_team=2` | Allow different cached teams. |
| `lifebar_alive=1` | Allow viewers who are alive. |
| `lifebar_alive=2` | Allow viewers who are not alive. This is not a check for a particular spectator camera mode. |

The filter uses the host’s own team and alive flag, not the player they are spectating. The [team mapping][teaminfo] stores teams other than the two playing teams as zero; the filter still compares that value, rather than inheriting the observed player’s team. A server with a specific spectator or information policy should define it explicitly rather than calling “not alive” synonymous with it.

The plugin’s [hook switch][hook] registers the full-pack hook only when at least one of the two filters is nonzero. That avoids doing this work on every entity snapshot when the visibility policy is unrestricted. It also means the **hide-my-own-bar rule in that hook is not applied by this plugin with both settings at zero**. Whether a client actually sees its own bar in a specific camera mode is a separate rendering question. If self-hiding is a requirement, it must be accounted for even in the nominally unfiltered mode.

For a private-server check, use one target, an ally and an enemy. Compare the same damage and heal while switching the team filter; the target’s frame should not change merely because another viewer is looking. Then repeat as a dead viewer and a spectator, and try the default 0/0 settings in the camera modes you support. Disconnect and reconnect the target to verify that the old attachment is gone. Check the visibility policy and the entity lifetime independently.

[project]: https://github.com/Next21Team/Lifebar/tree/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400
[team]: https://github.com/orgs/Next21Team/repositories
[credit]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L9-L11
[readme]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/README.md
[load]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L43-L59
[attach]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L77-L101
[spawn]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L115-L141
[disconnect]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L103-L113
[sprite]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/sprites/next21_efk/lifebar_def.spr
[health]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L162-L176
[recipient]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L143-L160
[teaminfo]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L178-L208
[hook]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L210-L237
