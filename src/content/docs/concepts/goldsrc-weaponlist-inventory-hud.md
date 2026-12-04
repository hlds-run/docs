---
title: Weapon lists, active HUD state, and thrown entities in GoldSrc
description: Separate selector slots and weapon IDs from server inventory, clip and reserve ammo, and projectiles that exist in the world.
---

When a custom Counter-Strike 1.6 weapon appears under the wrong key or shows the wrong ammo, changing its weapon ID is rarely the first thing to try. The game DLL owns the item and its rules; user messages describe parts of that state to the client. A projectile in flight is yet another entity. The distinction matters whether you're modifying a stock item or [using a plugin registry](../goldsrc-custom-weapon-evolution/).
For a concrete HUD use, compare [s1lent’s Snowball](../amxx-snowball-weapon-identity/) and [Zombie Panic’s sprite crosshair](../hedgehog-fog-zombie-panic-sprite-crosshair/).


## Read the message that owns the state

| Message | What the pinned ReGameDLL_CS sends | What it doesn't do |
| --- | --- | --- |
| [`WeaponList`][weaponlist] | Name, primary ammo index and max, secondary ammo index and max, selector slot and position, weapon ID, and flags. | It does not create a weapon object, give it to the player, or set a live clip count. |
| [`CurWeapon`][curweapon] | State, weapon ID, and clip count. The update code can also send a non-active state for another weapon. | It does not describe reserve ammo or move the item to another selector slot. |
| [`AmmoX`][ammox] | Ammo index and current reserve count, clamped to the byte range by this sender. | The index is not a weapon ID; several weapons can refer to the same ammo pool. |

~~~mermaid
flowchart TD
    A["WeaponList: slot, position and ammo references"] --> B["Client metadata keyed by weapon ID"]
    C["CurWeapon: state and clip"] --> B
    D["AmmoX: reserve count"] --> E["Client ammo pool keyed by ammo index"]
    B -.->|Looks up the ammo index| E
~~~

*The client uses a weapon ID to find the entry and an ammo index to find its reserve count. Slot and position only describe where the entry appears in the selector.*

Compare the sender with [Valve's Half-Life SDK client][hl-receiver]. That client reads the selector coordinates and ID separately, validates the fields, and [stores weapon metadata by ID][hl-cache]. Its [`CurWeapon` reader][hl-current] resolves the same ID before touching the clip and active HUD entry. Its [`AmmoX` reader][hl-ammo] updates a different array, keyed by ammo index. This is Valve's **Half-Life** client source, not a publication of the retail CS 1.6 client. It makes the protocol distinction visible without assuming the two clients implement every limit or edge case identically.

Slot and position are selector coordinates, not synonyms for ID or inventory slot. For example, the pinned CS [AK-47 `ItemInfo`][ak47-info] uses HUD slot `0`, position `1` and the ID `WEAPON_AK47`; its [server-side `iItemSlot()`][ak47-slot] returns `PRIMARY_WEAPON_SLOT`, which is what [inventory insertion][inventory] uses. Moving a row in the HUD is not the same operation as changing where an item is linked in the player's inventory.

| Easy mistake | Check instead |
| --- | --- |
| Send a second `WeaponList` row with the same ID at another position and expect both entries to be independent. | On the inspected Half-Life client it updates the same ID's metadata. Follow each ID from the server's item to the intended client receiver before assuming a new ID is supported. |
| Change the max in `WeaponList` to fix the magazine or refill reserves. | Inspect the live clip in `CurWeapon`, and the actual ammo pool behind the `AmmoX` index. Changing a displayed limit doesn't add rounds to either one. |
| Treat a new HUD name as a new selectable class. | Trace the selection command to the server's [command handler][select-root] and [item lookup][select-item]. A custom name may need an alias back to the real item; [CustomWeaponsAPI routes its weapon-selection command to the configured stock reference][select-alias]. |

## The thrown object isn't the held item

[ReGameDLL_CS's throw hook][throw] takes a held `CBasePlayerWeapon` and returns a `CGrenade` for supported stock IDs. A [flashbang's throw path][throw-weapon] supplies the held weapon to that hook and updates the player's ammo separately. The returned projectile has its own entity lifetime. A change to its model or touch behavior won't create a new weapon in the selector or change the clip of some held item.

CustomWeaponsAPI makes this distinction explicit in its [post-throw hook][cw-throw]: it looks up the variant on the **input item**, then applies the variant tag and configured model to the **returned projectile**. The take-away isn't to invent a message or ID for every effect. Decide which object owns the behavior, and use the messages only to represent what that object and the player actually do.

[weaponlist]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L235-L267
[select-root]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L3545-L3558
[curweapon]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.cpp#L1352-L1385
[ammox]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L7402-L7417
[inventory]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L7174-L7208
[throw]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L3529-L3541
[ak47-info]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_ak47.cpp#L42-L56
[throw-weapon]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_flashbang.cpp#L194-L221
[hl-receiver]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/cl_dll/ammo.cpp#L649-L698
[hl-current]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/cl_dll/ammo.cpp#L573-L623
[hl-ammo]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/cl_dll/ammo.cpp#L497-L507
[hl-cache]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/cl_dll/ammohistory.h#L46-L54
[select-alias]: https://github.com/AmxxModularEcosystem/CustomWeaponsAPI/blob/e51ae2799ab0573c5d7001db58556d0b5803ab4b/amxmodx/scripting/Cwapi/Core/CWeapons/Hooks.inc#L169-L199
[cw-throw]: https://github.com/AmxxModularEcosystem/CustomWeaponsAPI/blob/e51ae2799ab0573c5d7001db58556d0b5803ab4b/amxmodx/scripting/Cwapi/Core/CWeapons/Hooks.inc#L144-L164
[ak47-slot]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.h#L721-L730
[select-item]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L6276-L6306
