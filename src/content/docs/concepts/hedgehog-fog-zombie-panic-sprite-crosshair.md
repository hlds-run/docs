---
title: How Zombie Panic draws a custom sprite crosshair
description: Follow Hedgehog Fog’s custom HUD sprite from a weapon descriptor and WeaponList to the client’s normal and zoomed crosshair paths.
---

**Hedgehog Fog** does not put a sprite entity in front of the player to draw this crosshair. The mod supplies a sprite through the weapon HUD system already present in the game client. The particularly neat part is the separation: a small descriptor picks the artwork, the shared Modding Kit delivers the weapon identity and downloads, and a separate HUD plugin resolves the conflict between the stock reticle and the sprite.

This walkthrough reads [CS Zombie Panic 1.5.3][zp] and [AMXX Modding Kit 1.0.4][kit], the dependency selected in the [mod’s build configuration][build]. The client-side explanation is checked against a [pinned CS client reconstruction][client]; it is corroborating source, not a claim that Valve published the retail CS client or that every client build was tested.

## Give the client a HUD name and artwork

The mod’s [Magnum class][register] uses the [name constant][name] `zombiepanic/v100/weapon_357`. The Kit builds `sprites/<name>.txt` from the class name. It [precaches the descriptor and sprites as generic resources][precache]; its [sprite scanner][scanner] takes the sprite token from each seven-field entry, creates the resource path and checks that it exists. This downloads HUD resources, not a world model.

In the [shipped descriptor][desc], the `crosshair` entry uses resolution key `640`, sprite `zombiepanic/v100/magnum_xhair`, and rectangle `0 0 64 64`. The `autoaim` entry points to the same artwork and rectangle. The four numbers are source-image X, Y, width and height: the rectangle starts in the upper-left of the sprite, not at screen coordinate (0, 0). The resolution field selects a matching resource entry; it does not set the player’s video mode. The server does not supply a screen offset, world units, scale or depth. The client handles HUD placement; how large the artwork appears depends on its rectangle, transparent margins and the client’s HUD renderer.

After [successful AddToPlayer][pickup], the Kit sends [WeaponList][payload] with `MSG_ONE` to the live human recipient, including the name, ammo fields, slot, position, weapon ID and flags. The reconstructed client [reads the registration][client-list] and [loads HUD resources by name][client-sprites]. `WeaponList` describes the weapon; `CurWeapon` says which registered ID is active and updates its clip. The sprite handle and the game item are not the same object. Using a different ID in those two messages does not select the desired artwork, even if the files downloaded correctly.

~~~mermaid
flowchart LR
  accTitle: The custom crosshair asset and active weapon converge in the client HUD
  A["Weapon name from WeaponList"] --> B["Load named descriptor and sprite"]
  C["Active ID from CurWeapon"] --> D["Look up the weapon in the client HUD"]
  B --> D
  D --> E["Client chooses and draws sprite"]
~~~

## Hide the competing reticle, then refresh the sprite

Zombie Panic’s [HUD event hooks][events] watch selected `HideWeapon` and active `CurWeapon` updates. Its [HideWeapon message hook][mask] remembers the incoming mask per recipient before adding the mod’s own HUD policy bits. Its [crosshair refresh][refresh] then sends this ordered sequence to the same client:

1. Send `HideWeapon` with that recipient’s stored mask plus the normal and observer crosshair bits.
2. Send `SetFOV(89)` to enter the client's below-90 resource-selection branch.
3. For an alive player with an active item, send active `CurWeapon` with the actual item ID and clip.
4. Send `SetFOV` again, with the player’s actual game-DLL `m_iFOV`. This is a message sequence, not a persistent edit to that member.

Why 89 rather than 90? In the [reconstructed `CurWeapon` handler][client-current], FOV at least 90 selects the normal entry and then hides the static sprite. Below 90 it selects the zoomed sprite without that final hide call. The [resource loader][client-sprites] falls back to the normal sprite if there is no `zoom` entry, which fits the shipped Magnum descriptor. The reconstruction also [clears the current sprite when handling specific hide bits][client-hide], so sending the same message in a different order is not equivalent. This explains the choice of branch and why the final FOV restore matters, not how long a particular retail client renders any intermediate state.

A common mistake is to replace the entire hide mask with only a crosshair bit. That can discard unrelated bits for the same recipient. Another is to draw a moving world sprite to compensate for a missing HUD registration. Trace the files, ID and current-weapon refresh first. For an in-world marker that actually needs a depth, see [Zombie Panic’s objective markers](../hedgehog-fog-zombie-panic-objective-markers/).

## State ownership and fallback

The game DLL owns the real FOV and active item. The Kit owns the name-to-weapon registration for its recipients; the client owns the HUD resource lookup and sprite selection. The mod separately [handles ResetHUD][events] with its own hide policy. None of these operations is a global entity update, and the Kit also has a [stock WeaponList branch][payload] that writes the original item metadata when that code is reached for a non-custom item. That branch is not a universal custom-sprite failure handler. There is no explicit promise here to restore a native crosshair cleanly with any conflicting HUD plugin or when artwork is missing.

To diagnose a private test server, check two recipients with different active weapons. Inspect download presence, the received WeaponList name and ID, the CurWeapon ID, the hide mask, and the final FOV separately. Test switching away and back, a scoped weapon if your build allows one, death, observer transitions, and HUD reset; note whether a missing or misnamed descriptor produces no sprite versus merely the wrong sprite. A valid asset proves only that the client can load it, not that the intended weapon state selected it. No in-game testing was performed for this walkthrough.

[zp]: https://github.com/hedgefog/cs-zombie-panic/tree/342094e168dde530dff455cf6c46bd5322141fc8
[kit]: https://github.com/hedgefog/amxx-modding-kit/tree/60562248ba5e1c769b99a676fe593e323ef5938f
[build]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/.amxxpack.json#L1-L23
[client]: https://github.com/FWGS/cs16-client/tree/421af6520f669753699546e49cb9ad81f0e86454
[register]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/weapons/357.sma#L16-L48
[name]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/include/zombiepanic_const.inc#L257-L263
[precache]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L2240-L2250
[scanner]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L2002-L2049
[desc]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/assets/sprites/zombiepanic/v100/weapon_357.txt#L1-L6
[pickup]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L1573-L1580
[payload]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L1938-L1980
[client-list]: https://github.com/FWGS/cs16-client/blob/421af6520f669753699546e49cb9ad81f0e86454/cl_dll/ammo.cpp#L657-L699
[client-sprites]: https://github.com/FWGS/cs16-client/blob/421af6520f669753699546e49cb9ad81f0e86454/cl_dll/ammo.cpp#L85-L155
[events]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/core/hud.sma#L70-L105
[mask]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/core/hud.sma#L194-L202
[refresh]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/core/hud.sma#L317-L346
[client-current]: https://github.com/FWGS/cs16-client/blob/421af6520f669753699546e49cb9ad81f0e86454/cl_dll/ammo.cpp#L582-L652
[client-hide]: https://github.com/FWGS/cs16-client/blob/421af6520f669753699546e49cb9ad81f0e86454/cl_dll/ammo.cpp#L559-L575
