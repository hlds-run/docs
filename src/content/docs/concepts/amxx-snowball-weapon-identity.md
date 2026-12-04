---
title: What a snowball teaches about weapon IDs, slots and HUD entries
description: Trace s1lent’s Snowball selection and compare it with a named Modding Kit item and a genuinely allocated Half-Life WeaponMod ID.
---

In s1lent’s **Snowball 0.6 alpha**, a Counter-Strike 1.6 player can see a snowball entry without carrying a second server inventory item. The difference is the key idea: **the item the server owns, the menu position the client displays, and the number used to look up that display entry are not the same thing**. The thrown game entity is separate from all three.

The historical example below follows [a preserved source view][historical] that labels itself Snowball 0.6 alpha by **s1lent**. It is a mirror, not a verified author-controlled Git release. The decoded Pawn text in the source panel (LF line endings; no final newline added) had SHA-256 `422114a4c930308f1f98cef451f5d1e3d43243464d4f28e6003f0035f962d237` when checked. No source or assets from that mirror are reproduced here. The other examples below link to exact upstream commits and identify their authors separately.

## The knife and the snowball can be one item

In the default branch shown in the mirror, both the single-mode knife define and the smoke-grenade define are commented out. Read the pickup callback, the `weapon_snow` command, and the two helpers named `util__WeaponFetchSlot` and `util__SendWeaponList` together:

| Question | Answer in the mirrored default branch |
| --- | --- |
| What does the player actually own? | A knife item. The lookup walks the player’s inventory lists and compares the underlying item’s `m_iId` to [`CSW_KNIFE` (29)](../../reference/amxx/cstrike_const/macros-ids-of-weapons-in-cs-L22/#csw_knife). |
| What does the selector show? | Two `WeaponList` entries: `weapon_knife` at wire slot 2, position 1, using the knife ID; `weapon_snow` at the same wire slot, position 20, using value **2**. The plugin also sets the corresponding inventory bit and sends a pickup notification for that synthetic entry. It does not create another owned item in this branch. |
| What happens when the user selects snow? | The registered command finds the existing knife, marks its snow mode in `pev_impulse`, changes the active-item reference and deploys that same item. The normal-knife command path can clear the mode again. |
| What identifies a thrown snowball? | The plugin allocates a separate `info_target`, sets its classname to `snow` and marks it as the in-flight projectile. That marker is not a weapon ID, a HUD slot or the held item’s mode marker. |

There are two easy ways to misread those bytes. The numeral **2** in the synthetic ID happens also to be the **wire slot byte** in this example; their equality is incidental. The numeral **20** is the position within the slot, not a new server weapon ID. Enabling one of the compile-time alternatives changes these paths: this is not a claim that every s1lent Snowball build advertises two entries.

~~~mermaid
flowchart TD
  accTitle: The two selector entries lead to one real inventory entity
  A["Knife entry: ID 29, slot 2, position 1"] --> C["Same server-owned knife item"]
  B["Snow entry: ID 2, slot 2, position 20"] --> D["weapon_snow sets snow mode"]
  D --> C
  C --> E["Throw creates a separate projectile entity"]
~~~

For a view of the protocol from the other side, the [FWGS CS16Client reader][reader] decodes the name, ammo fields, slot, position, ID and flags separately. The [selection path][selection] sends the selected entry’s name back as a command. That source is a public reimplementation, not a claim about all Valve binaries. Use it to understand the message contract; test the client builds you actually support.

## Two other designs separate identity in different ways

**Hedgehog Fog’s CS Snow Wars** is a different project, not a newer release of s1lent’s plugin. Its [build configuration][snow-build] pins AMXX Modding Kit 1.0.4. The [Snowball class][snow-class] registers a named custom class, expressly sets zero-based slot **0** and position **5**, and chooses a [fixed mod-local numeric ID of **1**][snow-id]. That numeric ID is not a globally allocated new Counter-Strike weapon number. The kit has another identifier entirely: [its class registry][class-registry] allocates an internal class ID at registration and maps the class name to it. Do not copy that ID into an inventory field.

In this pinned kit, the [ItemSlot hook][itemslot] returns the class member plus one for the engine-facing method. The [WeaponList writer][kit-message] sends the unadjusted slot member in the wire field, then position and weapon ID as separate bytes. The non-stock classname has a [selection command shim][alias]; its [selection helper][kit-select] finds an owned item **by classname**, holsters the old one and updates active-item state. The [HUD assets loader][kit-assets] loads a sprite manifest using the class name, not the numeric ID. [Projectile creation][snow-projectile] is still a different path in the mod. Credit for the designs and source belongs to Hedgehog Fog and the projects’ contributors; see the pinned [Snow Wars license][snow-license] and [asset credits][snow-credits].

**Half-Life WeaponMod** provides a concrete example of a **dynamically assigned weapon ID**, in a separate Half-Life SDK rather than a Counter-Strike compatibility recipe. In the [pinned fork’s registration code][wpn-alloc], [`WpnMod_RegisterWeapon`](../../reference/weaponmod/hl_wpnmod/WpnMod_RegisterWeapon/) finds the first unused item-info ID, then stores that ID separately from the caller’s slot and position. The latter two arguments are converted from the one-based API to zero-based stored fields. The [native wrapper][wpn-wrapper] returns the allocated number, with zero signalling failure. Callers must use the returned ID rather than infer one from slot, position or registration order. This example does not establish that s1lent used WeaponMod or allocated a dynamic ID in this Snowball build.

## Debug the mismatch by following the selection

**Don’t** treat a working icon as proof there is a separate item, or pass its slot number to server inventory lookups. **Do** check three pieces in order:

1. Inspect the held server entity after the selection. Compare its classname, item ID and any plugin mode flag. Throw one snowball and confirm that the new entity is not the selected inventory entity.
2. Record the recipient’s `WeaponList` name, slot, position and ID as separate fields. Check the sprite manifest named by the entry rather than searching by the projectile classname.
3. Follow the selection command back to the handler. Confirm it resolves an item the player still owns, then switches to the intended item or mode. Repeat after changing back to the knife. If your design registers an ID dynamically, check the returned value rather than hard-coding the ID from one run.

These observations are from source. They do not prove that the historical combination of client position, ID and sprite resources works on every build or coexists with unrelated weapon plugins. See [events and message hooks](../amxx-events-and-message-hooks/) for why a client message is not the authoritative gameplay state.

[historical]: https://cshost.com.ua/plugins_download/snowball
[reader]: https://github.com/FWGS/cs16-client/blob/6a6e96b4c71173d6d16a531cdb4fb7bc4c90093f/cl_dll/ammo.cpp#L657-L701
[selection]: https://github.com/FWGS/cs16-client/blob/6a6e96b4c71173d6d16a531cdb4fb7bc4c90093f/cl_dll/ammo.cpp#L386-L407
[snow-build]: https://github.com/Hedgefog/cs-snow-wars/blob/c0a8cf6685c1c523bb87f4656e0386f2bf2c82f5/.amxxpack.json#L10-L23
[snow-class]: https://github.com/Hedgefog/cs-snow-wars/blob/c0a8cf6685c1c523bb87f4656e0386f2bf2c82f5/src/scripts/weapons/snowball.sma#L22-L52
[snow-id]: https://github.com/Hedgefog/cs-snow-wars/blob/c0a8cf6685c1c523bb87f4656e0386f2bf2c82f5/src/include/snowwars_const.inc#L185-L194
[snow-projectile]: https://github.com/Hedgefog/cs-snow-wars/blob/c0a8cf6685c1c523bb87f4656e0386f2bf2c82f5/src/scripts/weapons/snowball.sma#L108-L122
[snow-license]: https://github.com/Hedgefog/cs-snow-wars/blob/c0a8cf6685c1c523bb87f4656e0386f2bf2c82f5/LICENSE
[snow-credits]: https://github.com/Hedgefog/cs-snow-wars/blob/c0a8cf6685c1c523bb87f4656e0386f2bf2c82f5/CREDITS.md
[class-registry]: https://github.com/Hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L2091-L2142
[itemslot]: https://github.com/Hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L1307-L1317
[kit-message]: https://github.com/Hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L1938-L1959
[alias]: https://github.com/Hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L1101-L1107
[kit-select]: https://github.com/Hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/util/combat_util.inc#L538-L560
[kit-assets]: https://github.com/Hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-weapons/api_custom_weapons.sma#L2240-L2250
[wpn-alloc]: https://github.com/tmp64/weaponmod/blob/ec67f02d3353d6bf5a41eedcec1033aa7af308d6/src/wpnmod_items.cpp#L321-L350
[wpn-wrapper]: https://github.com/tmp64/weaponmod/blob/ec67f02d3353d6bf5a41eedcec1033aa7af308d6/src/wpnmod_natives.cpp#L862-L873
