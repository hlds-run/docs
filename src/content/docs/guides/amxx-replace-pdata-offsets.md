---
title: Replace hardcoded entity offsets in AMX Mod X
description: Translate old Counter-Strike pdata constants into named Fakemeta fields, then verify the result without writing to game memory.
discussion: docs/guides/amxx-replace-pdata-offsets
---

An old Pawn plugin might use `115` to mean a player’s money and `373` to mean their active item. Those numbers told AMX Mod X where to look inside a Counter-Strike Game DLL object. With modern Fakemeta, pass the **class and field name** instead. This guide uses Counter-Strike 1.6 as a concrete example; the same workflow applies to other GoldSrc mods when their field is listed in the matching gamedata.

## 1. Identify what the old number meant

[MeRcyLeZZ’s Zombie Plague, in this archived source copy](https://github.com/sekys/cs-amxpackage/blob/9c982f31c031d240d88d91d1fddefdf1d3542816/zombie_plague40.sma#L759-L805), defines `OFFSET_CSMONEY` as `115` in the 32-bit branch and uses `OFFSET_LINUX = 5`. Its [Money message handler](https://github.com/sekys/cs-amxpackage/blob/9c982f31c031d240d88d91d1fddefdf1d3542816/zombie_plague40.sma#L4775-L4784) zeroes the account and suppresses the outgoing message. In a separate [2011 AlliedModders plugin-development thread](https://forums.alliedmods.net/archive/index.php/t-149167.html), developers used Ham’s `get_pdata_cbase(playerId, 373)` for the player’s active item. A [community weapon plugin template](https://github.com/Cristian505Code/AMX-Mod-X-Codes/blob/f9feb2fb572dbdb7bb39dd8f82b91cf69e087954/custom_weapon_template.sma#L318-L332) illustrates the same approach with explicit `m_pActiveItem` and `linux_diff_player` constants, and [uses a different adjustment for weapon fields](https://github.com/Cristian505Code/AMX-Mod-X-Codes/blob/f9feb2fb572dbdb7bb39dd8f82b91cf69e087954/custom_weapon_template.sma#L55-L73).

| Old expression | What the field holds | Named replacement |
| --- | --- | --- |
| `get_pdata_int(id, 115, 5)` | An integer balance | `get_ent_data(id, "CBasePlayer", "m_iAccount")` |
| `get_pdata_cbase(id, 373)` | A pointer to the active player item | `get_ent_data_entity(id, "CBasePlayer", "m_pActiveItem")` |

The first row shows a **read** equivalent for comparison. Zombie Plague’s actual handler **wrote** the field. Its named low-level counterpart is `set_ent_data(id, "CBasePlayer", "m_iAccount", 0)`. That replaces only the write, not the handler’s decision to suppress a message. If your goal is ordinary money handling, prefer [`cs_get_user_money`](../../reference/amxx/cstrike/cs_get_user_money/) or [`cs_set_user_money`](../../reference/amxx/cstrike/cs_set_user_money/); the latter sends a Money update to the HUD. Do not blindly substitute it inside a Money message hook, where generating another message changes the behavior.

## 2. Compare the named read with the purpose-built API

Keep the probe read-only and use it on a private Counter-Strike test server. Save it as `named_pdata_probe.sma`:

```pawn title="named_pdata_probe.sma"
#include <amxmodx>
#include <cstrike>
#include <fakemeta>

public stock const PluginName[] = "Named pdata probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-replace-pdata-offsets/";
public stock const PluginDescription[] = "Read equivalent named and offset-based Counter-Strike fields.";

public plugin_init()
{
    register_clcmd("named_pdata_probe", "CmdProbe");
}

public CmdProbe(id)
{
    if (!is_user_connected(id) || pev_valid(id) != 2)
        return PLUGIN_HANDLED;

    new balance = get_ent_data(id, "CBasePlayer", "m_iAccount");
    new moduleBalance = cs_get_user_money(id);
    new activeItem = get_ent_data_entity(id, "CBasePlayer", "m_pActiveItem");

    console_print(id, "Money: Fakemeta=%d Cstrike=%d", balance, moduleBalance);
    if (activeItem == -1)
        console_print(id, "No active item");
    else
        console_print(id, "Active item entity: %d", activeItem);

    return PLUGIN_HANDLED;
}
```

The two balance reads should agree. Run the command again after a purchase and after switching to another item. The active-item result is an **entity index**, not a `CSW_*` weapon type, and its test value is not a fixed number. A missing item is `-1`; a missing gamedata entry or a type mismatch is a native error.

## 3. Remove the offset, not the behavior

Use [`get_ent_data`](../../reference/amxx/fakemeta/get_ent_data/) for integer-like fields, [`get_ent_data_entity`](../../reference/amxx/fakemeta/get_ent_data_entity/) for supported entity reference types, and the float, vector or string variant when the gamedata type calls for it. Keep a check that the entity is valid and has private data. Do not assume a class name validates an arbitrary entity’s C++ type.

Once the named path has been tested on the mods and platforms you support, remove the old numeric constants and platform deltas. If the field is absent from gamedata, verify support rather than guessing an offset. See [how Fakemeta resolves a field from gamedata](../../concepts/amxx-fakemeta-entity-gamedata/) for a read-only metadata check and [how to trace a virtual call](../goldsrc-trace-fakemeta-ham-calls/) when you want a method, not a field.
