---
title: How AddToFullPack changes what each player sees
description: Learn when to use FM_AddToFullPack in GoldSrc, how pre and post hooks differ, and why hiding a model is not the same as excluding its state.
---

Two players open the same map-vote screen. One hovers over Dust II, the other over Inferno. The server can use the same cursor entity for both: it puts a different cursor position in each player's snapshot. That's what [`FM_AddToFullPack`](../../reference/amxx/fakemeta_const/enum-L398/#fm_addtofullpack) is for: making a decision about **one entity for one recipient**, without changing the entity in the shared world.

## Pick the layer that owns the change

| What you want | Where it belongs |
| --- | --- |
| Move a prop for everyone, including server-side collision. | Update the server entity once. No full-pack hook needed. |
| Move a decorative cursor or change a highlight only for one viewer. | Edit the outgoing entity state in a **post** hook. |
| Keep a plugin-owned entity out of one viewer's entity list. | Veto it in a **pre** hook if the Game DLL does not already offer the visibility rule. |

In the callback, `ent` is the candidate entity and `host` is the recipient, not necessarily its owner or the player a spectator is watching. `es` is the outgoing state handle for that call. Read or modify it during the callback; don't keep it in a player array to use later.

~~~mermaid
flowchart LR
  accTitle: One server entity is included with different data for two viewers
  E["Shared cursor entity"] --> A["Viewer A: include, position over Dust II"]
  E --> B["Viewer B: include, position over Inferno"]
  E --> C["Outside vote: pre-hook excludes it"]
~~~

## Exclude in pre, edit in post

**Pre** runs before the Game DLL builds the candidate's state. To exclude a known entity for this recipient, set the underlying return with [`forward_return(FMV_CELL, 0)`](../../reference/amxx/fakemeta/forward_return/) and return `FMRES_SUPERCEDE`. For candidates you don't handle, return `FMRES_IGNORED`. The [Fakemeta wrapper][wrapper] treats these as two different values: zero tells the engine not to include the entity; `FMRES_SUPERCEDE` tells Metamod to skip the original routine. Don't force an inclusion by returning nonzero here: skipping the original also skips the normal initialization of the outgoing state.

**Post** runs after the original would have built the state. Check [`get_orig_retval()`](../../reference/amxx/fakemeta/get_orig_retval/); if it is zero, leave the state alone. This is not a guarantee of inclusion when other plugins override the result, and a plugin that supercedes the original can leave the state unbuilt. For a normally accepted candidate, use [`set_es`](../../reference/amxx/fakemeta/set_es/) to change only the fields you need, for example `ES_Origin` for a decorative cursor. Return `FMRES_IGNORED`; your change is in the state, not in the hook return. **Don't** use `set_pev(ent, pev_origin, ...)` to move it independently for each host: that writes to the shared server entity. Conversely, an `ES_Origin` change is not a server-side teleport or collision update.

The [pinned ReHLDS send loop][send] asks the Game DLL to pack a candidate and keeps its state when the call returns nonzero. The [ReGameDLL_CS implementation][cull] can reject a candidate for visibility before it [fills the outgoing state][fill]. Some engine builds can skip candidates even earlier. Moving the outgoing position in post does not rerun culling at that new position, and a hook call is not proof the entity was sent. Conversely, if only the owner should see an entity, check whether your Game DLL already supports that rule: ReGameDLL_CS builds with its extensions have `EF_OWNER_VISIBILITY`, which is tested before state is built.

## Two useful patterns in real plugins

- **Vote UI:** [Mistrick's Map Manager GUI][map-gui] excludes vote entities for players outside the GUI in pre, then customizes the cursor position and hover effect in post. Its [separate visibility hook][map-visibility] lets those GUI entities pass the world visibility check. That matters for an interface placed in a remote part of the map: a post hook alone cannot make a rejected entity visible. See the [complete GUI walkthrough](../amxx-map-manager-graphical-vote/).
- **Viewer-only rendering:** [Psycrow's Next21Team Lifebar][lifebar] sets `EF_NODRAW` in the outgoing `ES_Effects` for selected viewers. This changes rendering, not inclusion. The entity's state can still be sent, so a no-draw flag is not an information boundary. See [the Lifebar walkthrough](../next21-lifebar-per-viewer-sprites/).

**Check with two clients.** Make them hover over different choices in the same vote and verify that neither highlight follows the other player's cursor. In a test feature built from this pattern, switch eligibility off for one client and confirm the other still gets the effect. For a world-space marker, also move a viewer across a visibility boundary. Seeing it work from one camera doesn't verify the inclusion rules.

Once the effect needs a per-viewer hook, [keep the snapshot callback cheap](../../guides/amxx-optimize-add-to-full-pack/).

If your feature needs this hook, follow the [performance guide](../../guides/amxx-optimize-add-to-full-pack/) to keep it cheap and measure the result.

[wrapper]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/forward.cpp#L761-L774
[send]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L4858-L4919
[cull]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L4533-L4584
[fill]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L4607-L4629
[map-gui]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L547-L602
[map-visibility]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L604-L611
[lifebar]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L143-L160
