---
title: Effects flags, render fields, and per-viewer state
description: Separate effects flags from render fields, compare ReAPI, Fakemeta and Engine, and choose between shared state and one viewer's outgoing state.
---

A map-vote tile can glow for everyone, glow only for the player hovering over it, or stop drawing when the vote ends. These aren't three names for the same operation. First choose **what** you want to change, then **whose** state you want to change.

## Effects flags are not render settings

The [`EF_*` constants][flags] are bits in one integer, such as `EF_NODRAW` or `EF_NOINTERP`. Change only the bits you own. A glow shell, on the other hand, is a render effect selected with `kRenderFxGlowShell`. It belongs in `renderfx`, not in the `effects` mask. Mode, RGB color, and amount are three other fields. The meaning of the amount depends on the selected rendering mode or effect; it is not always an opacity percentage.

~~~mermaid
flowchart LR
  accTitle: Hide a tile with an effects bit, or style its glow with rendering fields
  A["Change the vote tile"] --> B["Hide: add EF_NODRAW to effects"]
  A --> C["Glow: set renderfx, mode, RGB and amount"]
~~~

For an initialized server entity, these two alternatives set the **same world-state bit**. The ReAPI constant is spelled **`var_effects`**, not `VAR_effects`.

~~~pawn
// ReAPI, with <reapi>
set_entvar(tile, var_effects, get_entvar(tile, var_effects) | EF_NODRAW);

// Fakemeta, with <fakemeta>
set_pev(tile, pev_effects, pev(tile, pev_effects) | EF_NODRAW);
~~~

Use `effects & ~EF_NODRAW` to clear that bit when the same feature should reveal the tile. **Don't** assign `EF_NODRAW` to the whole mask: that erases other effects. The pinned [ReAPI setter][reapi] writes to the entity's `entvars_t`, as [Fakemeta does][pev], but the ReAPI setter also requires initialized Game DLL private data in that version. Choose the API that fits your server and plugin dependencies, not just the shortest spelling.

## One world entity, or one viewer?

~~~mermaid
flowchart LR
  accTitle: The shared tile supplies common render state, which may be edited separately for each viewer
  E["World tile: normal rendering"] --> A["Viewer A snapshot: hovered, add glow"]
  E --> B["Viewer B snapshot: leave unchanged"]
~~~

| Where to write | Which API to use |
| --- | --- |
| Share one tile style with everyone who receives it. | Engine [`set_rendering`](../../reference/amxx/engine_stocks/set_rendering/) or Fakemeta [`fm_set_rendering`](../../reference/amxx/fakemeta_util/fm_set_rendering/). The [Engine stock][engine-stock] calls typed Engine setters; the [Fakemeta stock][fm-stock] calls `set_pev`. Both set the same four shared render fields, not `effects`. |
| Change just one shared render field. | Write the matching entvar, such as `pev_renderfx` or `var_renderfx`. The two stocks above also replace mode, color, and amount. |
| Change only one viewer's copy. | In a post [`FM_AddToFullPack`](../../reference/amxx/fakemeta_const/enum-L398/#fm_addtofullpack) callback for a normally included tile, use [`set_es`](../../reference/amxx/fakemeta/set_es/) on that callback's state handle. Choose `ES_Effects` for effect bits or the four `ES_Render*` fields for style. |

For a shared amber glow on a model tile, choose **one** of these lines when the tile's appearance changes:

~~~pawn
set_rendering(tile, kRenderFxGlowShell, 255, 160, 32, kRenderNormal, 20);
fm_set_rendering(tile, kRenderFxGlowShell, 255, 160, 32, kRenderNormal, 20);
~~~

For a personal glow, leave the shared tile's style alone. Use the same values only in the outgoing state for a viewer who is hovering over a tile. The following fragment assumes you've already checked inclusion, entity identity, and hover state:

~~~pawn
new const amber[3] = {255, 160, 32};
set_es(es, ES_RenderFx, kRenderFxGlowShell);
set_es(es, ES_RenderMode, kRenderNormal);
set_es(es, ES_RenderColor, amber);
set_es(es, ES_RenderAmt, 20);
~~~

The [Fakemeta setter][es] expects integer RGB cells for `ES_RenderColor` and an integer `ES_RenderAmt`. Don't pass the `Float:` RGB vector or amount that you would use with direct `pev_render*` setters. [ReGameDLL_CS][copy] performs a conversion when it copies the shared fields into a snapshot. Mistrick's [Map Manager GUI][gui] uses the per-viewer version for its hovered tile; the [full-pack overview](../goldsrc-addtofullpack-per-viewer/) explains the inclusion checks.

Two boundaries matter when testing. First, `EF_NODRAW` on a **server entity** can cause it to be excluded from a snapshot by [Game DLL culling][culling]. Setting the bit on **outgoing state** for a viewer isn't an exclusion mechanism: the client can still receive entity data. Second, none of these rendering changes updates the server's collision shape. An invisible solid can still stop a player. On a private server, compare two clients hovering over different tiles, and test collision separately on a solid prop rather than assuming it follows appearance.

[flags]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/hlsdk_const.inc#L131-L141
[reapi]: https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/src/natives/natives_members.cpp#L321-L343
[pev]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/pev.cpp#L345-L376
[engine-stock]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/engine_stocks.inc#L144-L157
[fm-stock]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/fakemeta_util.inc#L341-L353
[es]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/fm_tr2.cpp#L906-L928
[copy]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L4650-L4669
[culling]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L4533-L4554
[gui]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L558-L568
