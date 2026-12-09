---
title: How Fakemeta resolves entity fields from gamedata
description: Trace named private-data fields from a Game DLL class to typed Pawn values, and understand what the runtime checks do not prove.
---

`pev` reads fields from the engine’s `entvars_t`. An AMX Mod X plugin can also read a Game DLL entity’s **private data**, where the C++ object stores game-specific state. Fakemeta’s named field API resolves a class and member against the installed `addons/amxmodx/data/gamedata` tree; it does not inspect the binary to discover arbitrary fields. Ham methods use a separate mechanism: see [how virtual calls reach a C++ implementation](../../guides/goldsrc-trace-fakemeta-ham-calls/).

## What used to live inside the plugin

The old integer API took a base offset and a Linux adjustment. On 32-bit Counter-Strike, `115` for `m_iAccount` meant **115 four-byte units from the object start**, not byte 115. On Linux, that example passed `+5` units, so the byte position was `(115 + 5) * 4 = 480`. The [implementation of `get_pdata_int`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/pdata.cpp#L65-L84) shows the unit conversion. Do not generalize this arithmetic to every legacy pdata native; some accept byte offsets.

The modern [Counter-Strike `CBasePlayer` gamedata](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/gamedata/common.games/entities.games/cstrike/offsets-cbaseplayer.txt) lists the following **byte offsets** for the selected snapshot:

| Member | C++ declaration | Gamedata type | Windows | Linux | macOS |
| --- | --- | --- | ---: | ---: | ---: |
| `m_iAccount` | `int` | `integer` | 460 | 480 | 480 |
| `m_pActiveItem` | `CBasePlayerItem *` | `classptr` | 1492 | 1512 | 1512 |

These numbers illustrate the old-to-new mapping; they are not input to the new natives. What moved out of the plugin was the layout knowledge, not the underlying dependency on the correct Game DLL layout. The [AMXX 1.9 API changes](https://wiki.alliedmods.net/AMX_Mod_X_1.9_API_Changes#Fakemeta) document the named API relative to 1.8.2, and the [1.9.0.5303 header](https://github.com/alliedmodders/amxmodx/blob/1.9.0.5303/plugins/include/fakemeta.inc#L3422-L3455) confirms it in that build. Do not infer support from a plugin’s old “1.8.3” label alone.

## Follow one field from source to Pawn

1. **Find the declaration.** For Counter-Strike, [the pinned ReGameDLL_CS `CBasePlayer` declaration](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.h#L851-L863) identifies the pointer’s target type. A header explains the field; it does not by itself prove offsets for any server binary.
2. **Match the installed gamedata.** Find the mod’s entity file and match the class, member and type. Look for an applicable entry for the current platform and any game/build requirements. A C++ member missing from your gamedata cannot be looked up by name just because it exists in the source.
3. **Choose the native by the configured type.** A `classptr` entity reference uses [`get_ent_data_entity`](../../reference/amxx/fakemeta/get_ent_data_entity/), not an integer getter. The module checks the entity and categorizes the configured field before converting the result to an entity index. Arrays use a zero-based `element` argument.
4. **Ensure the entity really belongs to that class.** A non-null private-data block and a valid gamedata entry are necessary. They do not prove that the private object behind the supplied entity index has that class layout. Establish the class from how the entity was obtained, and do not keep an index across a boundary where it may be reused without revalidation.

For comparison, stock Half-Life has its own [`valve` entry for `CBaseEntity::m_pGoalEnt`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/gamedata/common.games/entities.games/valve/offsets-cbaseentity.txt#L26-L40). It is also a `classptr`, but neither its field name nor its byte layout is borrowed from the Counter-Strike player example.

## Inspect configured metadata without touching an entity

On a Counter-Strike 1.6 test server with matching gamedata, compile `pdata_layout_report.sma` and run `pdata_layout_report` from the server console:

```pawn title="pdata_layout_report.sma"
#include <amxmodx>
#include <fakemeta>

public stock const PluginName[] = "Pdata layout report";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-fakemeta-entity-gamedata/";
public stock const PluginDescription[] = "Print a read-only report for named Game DLL fields.";

public plugin_init()
{
    register_srvcmd("pdata_layout_report", "CmdReport");
}

public CmdReport()
{
    new FieldType:type, arraySize;
    new bytes = find_ent_data_info("CBasePlayer", "m_pActiveItem", type, arraySize);

    server_print("Byte offset: %d; FIELD_CLASSPTR: %d; array size: %d",
        bytes, type == FIELD_CLASSPTR, arraySize);

    return PLUGIN_HANDLED;
}
```

On Linux with the cited gamedata the expected values are `1512`, `1` and `0`; Windows reports `1492` for the first value. The zero means this field is not an array in the metadata report. [`get_ent_data_size`](../../reference/amxx/fakemeta/get_ent_data_size/) instead returns one for a scalar. [`find_ent_data_info`](../../reference/amxx/fakemeta/find_ent_data_info/) reports a native error for a missing entry; it is not a quiet yes/no probe. The report reads the configuration, does not verify a live object or prove a binary match, and should not be used to pass the offset back into a legacy native.

For a concrete migration, see [Replace hardcoded entity offsets](../../guides/amxx-replace-pdata-offsets/). If the operation is provided by a game-specific native, prefer that API over an internal field when you need the game behavior, not just its stored value.
