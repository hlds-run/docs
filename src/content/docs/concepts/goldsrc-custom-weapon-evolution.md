---
title: How custom weapons evolved in GoldSrc server plugins
description: See what changed from model-swapped stock weapons to ReAPI hooks and plugin registries, and what still belongs to the game DLL and client.
---

In Counter-Strike 1.6 modding, a “custom weapon” can mean a new skin and rules for a stock item, a configuration-defined variant, or a new type that the game and client both understand. Those aren't interchangeable. A 2009 [Golden AK-47 plugin by AlejandroSk][golden-ak] and a recent [CustomWeaponsAPI release by ArKaNeMaN][cwapi-tag] show how much a server plugin can change without creating a new engine-level weapon class.

## The stock item was the starting point

The [ReGameDLL_CS AK-47 source][stock-ak] gives the stock item a game-DLL class, an internal weapon ID, a dropped model, ammo metadata, and a precached firing event. The model path is not the ID. The [firing code][stock-fire] publishes a playback event separately from changing the state of the weapon. Even in a stock item, the object, the metadata and the presentation aren't the same thing.

Early AMX Mod X plugins used an existing item as a base, then intercepted the points where that item was shown or used. The Golden AK release advertised an optional custom model and extra damage. FLWL's [AK-47 Grenadier][flwl-hooks] shows a later example of the same approach in source: Ham hooks attach to the stock AK-47 class, and the plugin [stores variant state on the item entity][flwl-item]. Item-local state can distinguish copies that share the same stock ID, or track state such as the extra ammo on one copy. It also distinguishes a variant that follows a dropped item from a bonus that belongs only to one player.

Different visual contexts have different owners. The first-person view model and the model other players see while the item is held are deploy concerns. A dropped pickup is a world-model concern. Changing the first-person model won't change the pickup on the ground, and none of those three model changes decides which firing event or client prediction logic runs.

## ReAPI makes the integration points clearer

[`RegisterHookChain`][hookchain] attaches callbacks to named ReGameDLL operations. CustomWeaponsAPI 1.0.4 [hooks inventory entry and removal, deployment, dropped-box models, reload and damage][modern-hooks]. Its [configuration reader][modern-config] accepts a named record with a stock `Reference`, optional clip and ammo settings, and view, player and world models. Its [give path][modern-give] passes that stock reference to [`rg_give_custom_item`][give-native]. The [native implementation][give-impl] gives an item using the supplied name and an [entity tag set before spawn][give-tag]; it doesn't define a new C++ class. When later callbacks run, the plugin [resolves that tag back to its own record][modern-identity].

~~~mermaid
flowchart TD
    A["Plugin record: custom name, models, rules"] --> B["Stock reference, e.g. weapon_deagle"]
    B --> C["Game DLL creates the stock item"]
    A --> D["Variant tag on that item"]
    C --> E["Stock weapon lifecycle"]
    D --> F["Hooks look up and apply variant rules"]
    E --> F
~~~

*The configuration selects an existing class. The item tag lets later hooks recover the plugin's variant, without giving the variant its own game-DLL class.*

This is a real improvement in separation: content can live in configuration, and hook callbacks can apply the configured policy at the appropriate lifecycle step. It isn't a claim that every hook in the plugin comes from ReAPI, or that its IDs expand the game's or client's weapon tables. The plugin registry answers *which configured variant is this?* The game DLL still answers *which weapon class am I executing?*

| Easy mistake | Better model |
| --- | --- |
| Identify a special pickup only by its stock class. | Identify the base class **and** the variant attached to the item; verify drop and pickup on another player. |
| Change a global weapon record for one special copy. | Keep per-item changes local when that is the intended scope. [`rg_set_iteminfo`][set-item] edits an item; [`rg_set_global_iteminfo`][set-global] edits the table for an ID. |
| Treat every native mentioning registration as a new inventory weapon. | Read what the native owns: [`rg_add_ammo_registry`][ammo-registry] adds an ammo name to the game DLL registry, and CSX [`custom_weapon_add`][csx] registers a stats entry. Neither operation creates a selectable game class. |

If you are changing the selector icon, magazine display, or in-flight behavior, first identify which state you mean. [Weapon lists, active HUD state, and thrown entities](../goldsrc-weaponlist-inventory-hud/) traces those separate paths.
- [Snowball’s two HUD entries for one knife](../amxx-snowball-weapon-identity/) is a concrete legacy contrast.

[golden-ak]: https://forums.alliedmods.net/showthread.php?t=91719
[cwapi-tag]: https://github.com/AmxxModularEcosystem/CustomWeaponsAPI/tree/1.0.4
[hookchain]: ../../reference/reapi/reapi/RegisterHookChain/
[give-native]: ../../reference/reapi/reapi_gamedll/rg_give_custom_item/
[set-item]: ../../reference/reapi/reapi_gamedll/rg_set_iteminfo/
[set-global]: ../../reference/reapi/reapi_gamedll/rg_set_global_iteminfo/
[ammo-registry]: ../../reference/reapi/reapi_gamedll/rg_add_ammo_registry/
[csx]: ../../reference/amxx/csx/custom_weapon_add/
[stock-ak]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_ak47.cpp#L3-L56
[stock-fire]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_ak47.cpp#L129-L142
[flwl-hooks]: https://github.com/FLWL/amxmodx-scripts/blob/cbcea8d5539bb791e775341d482b4975ed9d26e3/zombiemod/zp_wpn_ak47_grenadier/zp_wpn_ak47_grenadier.sma#L55-L69
[flwl-item]: https://github.com/FLWL/amxmodx-scripts/blob/cbcea8d5539bb791e775341d482b4975ed9d26e3/zombiemod/zp_wpn_ak47_grenadier/zp_wpn_ak47_grenadier.sma#L75-L102
[modern-hooks]: https://github.com/AmxxModularEcosystem/CustomWeaponsAPI/blob/e51ae2799ab0573c5d7001db58556d0b5803ab4b/amxmodx/scripting/Cwapi/Core/CWeapons/Hooks.inc#L47-L62
[modern-config]: https://github.com/AmxxModularEcosystem/CustomWeaponsAPI/blob/e51ae2799ab0573c5d7001db58556d0b5803ab4b/amxmodx/scripting/Cwapi/Core/CustomWeapons.inc#L390-L418
[modern-give]: https://github.com/AmxxModularEcosystem/CustomWeaponsAPI/blob/e51ae2799ab0573c5d7001db58556d0b5803ab4b/amxmodx/scripting/Cwapi/Core/CustomWeapons.inc#L273-L320
[modern-identity]: https://github.com/AmxxModularEcosystem/CustomWeaponsAPI/blob/e51ae2799ab0573c5d7001db58556d0b5803ab4b/amxmodx/scripting/Cwapi/Core/CustomWeapons.inc#L186-L218
[give-impl]: https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/src/natives/natives_misc.cpp#L113-L143
[give-tag]: https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/src/reapi_utils.cpp#L67-L85
