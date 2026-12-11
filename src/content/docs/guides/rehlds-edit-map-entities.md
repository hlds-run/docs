---
title: Edit map entities with a ReHLDS .ent file
description: Export a map's entity list and use it to replace ground weapons, edit team spawns, or remove hostages without rebuilding the BSP.
---

Use `sv_use_entity_file` to change the entities ReHLDS loads for one map. Start by changing the item on a single pickup in `$2000$`. Then remove a set of pickups, change and add team spawns on `cs_assault`, and see what happens to the round when you remove its hostages. The examples use Counter-Strike 1.6 with ReGameDLL_CS on a private ReHLDS server.

The excerpts identify individual blocks from the versions checked for this guide. Always export your server's own BSP first. Maps with the same filename can have different entities, coordinates, or brush-model numbers.

## Understand what the override replaces

A GoldSrc BSP contains compiled map geometry and a text section called the *entity lump*. The entity lump describes instances such as player starts, hostage NPCs, floor pickups, buttons, doors, cameras, and the world entity itself. At map load, the ReHLDS engine selects the text to parse. The Game DLL supplies the behavior associated with class names such as `armoury_entity` and `hostage_entity`. [Pinned ReHLDS map loader][loader] · [ReGameDLL_CS entity classes](../../concepts/regamedll-entity-classes/)

An `.ent` override supplies the **entire entity list** for that map. The engine does not look up the old `classname` or `origin` and merge individual records. It parses the file as the list to spawn. Keep the first `worldspawn` block and every other block you want to retain. The first block is parsed into the world entity, so moving a weapon or player-start block above it can damage the map load. [Pinned ReHLDS entity parser][parser]

The BSP still supplies the world geometry and compiled brush models. A point entity can use an origin and angles. A brush entity with a `model` value such as `*4` points into a submodel already compiled in that BSP. Copying that number from another map can select a different brush or an invalid model. Editing the override also leaves any entities subsequently created by plugins or the Game DLL under their own logic. Use the override for changes to the initial list, and inspect live entities separately when the result diverges from the file.

~~~mermaid
flowchart TD
    accTitle: How ReHLDS chooses an entity list when a map loads
    A["Load the map BSP"] --> B{"sv_use_entity_file"}
    B -->|"0"| D["Parse the embedded entity list"]
    B -->|"1 or 2"| C{"Can the map override be opened?"}
    C -->|"Existing and readable"| E["Parse the whole .ent file"]
    C -->|"Missing with 2"| F["Try to export the embedded list"]
    C -->|"Otherwise"| D
    F --> D
    D --> G["Spawn entities through the Game DLL"]
    E --> G
~~~

## Export a baseline and load a copy

Find the active game directory for your server instance. For a standard Counter-Strike installation, the paths are relative to `cstrike/`. ReHLDS derives the override name from the current map. For `cs_assault.bsp`, look for `cstrike/maps/cs_assault.ent`. For `$2000$.bsp`, use the literal name `cstrike/maps/$2000$.ent`. In a POSIX shell, single-quote the path so the shell leaves the dollar signs intact. The game server console is separate from the shell.

If a map already has an override, copy it somewhere outside the maps directory. Move it out of the way if you want to export from the BSP. Export mode only attempts to create a file when the path is absent, so it leaves an existing override in place.

Enter the following in the **game server console**:

~~~text
sv_use_entity_file 2
changelevel $2000$
~~~

On the first load with no `.ent`, ReHLDS tries to write a copy of the BSP's entity text to disk and spawns the embedded list. Look for the new file before drawing conclusions from the log. The message `Using default entities...` is consistent with an initial successful export and also appears if the override is unavailable. If the file never appears, check the map name, active game directory, and the game server process's write access. [Export and fallback code][loader]

| Setting | What to expect at map load |
| --- | --- |
| `0` | Read the embedded BSP list. An existing override stays on disk. |
| `1` | Read the override when it exists and opens successfully. Otherwise use the BSP list. |
| `2` | Read an existing override when it opens successfully. If the path is absent, try to export the BSP list and use the BSP list for that load. |

Make a baseline copy before editing. The following shell commands assume you are already in the active `cstrike` directory. They put the backup outside `maps/` so it cannot be selected as the map's override.

~~~sh
mkdir -p ent-backups
cp 'maps/$2000$.ent' 'ent-backups/$2000$.original.ent'
~~~

Open `maps/$2000$.ent` with a plain-text editor. An entity is a brace-delimited block of quoted key-value pairs. One block usually has a `classname` and may have `origin`, `angle` or `angles`, and class-specific keys. The examples show which lines to change. Apply each edit within the full export.

Before testing an edit, use `sv_use_entity_file 1` and reload the map. A round restart, including `mp_restartgame 1`, does not run the map-load path again. Check for `Using custom entity file: maps/$2000$.ent` in the server console. That message confirms the file was opened. Follow it with a behavior check for the specific change.

Use one private map load to establish the unchanged baseline and one per edit if possible. Comparing them is especially helpful if the server normally runs a weapon replacement plugin or sources a separate set of deathmatch spawn points. Keep the game mode and plugin list fixed while comparing. For a clean first test, use normal Counter-Strike team spawning and allow the map's pickups to work.

## Example 1. Replace one AK-47 pickup with an M4A1

On HawKMaK's [`$2000$` map][map-2000], the checked BSP contains a floor pickup at `-160 -120 -224`. Its `classname` is `armoury_entity`. The item selection belongs to ReGameDLL_CS. The Game DLL reads a numeric `item` key, precaches the corresponding model, and gives the item when a player can collect it. The numbers come from `ArmouryItemPack`, which is a separate enumeration from weapon IDs used in plugins. [Item enum][armoury-enum] · [Pickup spawn code][armoury-spawn] · [Pickup keys][armoury-keys]

Find this block. Field order can vary between exports.

~~~text
{
"origin" "-160 -120 -224"
"item" "4"
"count" "1"
"angles" "0 0 0"
"classname" "armoury_entity"
}
~~~

Change only `"item" "4"` to `"item" "6"`. Keep `classname`, `origin`, `count`, and `angles` as exported. Both rifles use this pickup class. The same position therefore gives you a controlled before-and-after comparison.

| `armoury_entity` item | Pickup in the pinned ReGameDLL_CS build |
| --- | --- |
| `0` | MP5 Navy |
| `4` | AK-47 |
| `6` | M4A1 |
| `10` | AWP |
| `12` | XM1014 |
| `15` | HE grenade |

Inspect `git diff --no-index` or `diff -u` against the backup. For this exercise the diff should contain one changed value within one block.

~~~sh
diff -u 'ent-backups/$2000$.original.ent' 'maps/$2000$.ent'
~~~

Reload `$2000$` with mode `1`. Join the same team you used on the baseline, walk to the pickup, and collect it with an empty primary weapon slot. Check the model on the floor and the weapon in inventory. Start the next round and check the same spot again. If the model changed but collection did not work, test with a player who has no primary weapon and check for server rules or plugins that restrict the item. If the old AK remained, first look for the custom-file log and check the exact block you edited. There are several AK pickups on this BSP.

The `count` key is the pickup's starting quantity. It does not create multiple separate floor models. The Game DLL can adjust pickup counts between rounds, depending on game rules and server settings. For this replacement, retaining `count` keeps those behaviors comparable. [Round restart and pickup handling][armoury-spawn]

## Example 2. Remove only the two AWP pickups

Once the single item edit works, remove the AWP pickups while retaining the rest of the map's equipment. This is a delete of two complete records. It is also an example of selecting blocks by multiple keys, rather than searching for a value in isolation.

In the checked `$2000$` sample, two `armoury_entity` blocks use `"item" "10"`. One is at `0 432 -80`. Find both blocks in your export and inspect their class and item together. Map variants may have more AWP pickups at different origins. Review every match before deleting it.

~~~text
{
"origin" "0 432 -80"
"item" "10"
"count" "1"
"angles" "0 0 0"
"classname" "armoury_entity"
}
~~~

Delete the block from its opening brace through its closing brace. Repeat for the other AWP. Keep the AK-47/M4A1 edit if you want to test both changes together, or start again from the baseline to isolate the removal. If you only delete the `item` line, the pickup still exists. In this build the zero-valued armoury item is MP5 Navy. Some pickups in the sample already omit the key. If you set `count` to zero, `CArmoury::Spawn()` normalizes it to one, so that edit also keeps a pickup. [Item enum][armoury-enum] · [Pickup spawn code][armoury-spawn]

Verify that your diff removed two complete blocks and kept the surrounding braces. Reload the map. Walk both locations and confirm that the AWP pickups are absent at round start. Pick up a neighboring rifle and a grenade to verify that the rest of the equipment survived. Restart the round and repeat the check. A weapon bought, dropped by another player, or created by a plugin can still appear during play. The check is for the map's original floor pickups, so test before those other sources can add weapons.

If you later want two rifles in separate places, use two `armoury_entity` blocks with distinct, checked origins. Start by selecting a clear spot near the area you already tested. Test the new pickup on the floor and through a round reset before placing more. Its final floor position can differ from the raw `origin` because the Game DLL gives the pickup toss movement and its restart path can drop it to the floor.

## Example 3. Turn, move, remove, and add team spawns

Export `cs_assault` separately. Its map name, files, and backup are independent of `$2000$`. In standard Counter-Strike team play, `info_player_start` is a CT spawn and `info_player_deathmatch` is a Terrorist spawn. Other GoldSrc mods can use these class names differently. The pinned Game DLL's alternate random-spawn path can select separate `info_spawn_point` entities, so use normal team spawning when testing these examples. Also check for a server plugin that selects positions by its own configuration. [Team spawn selection][team-spawns]

The checked `cs_assault` BSP has ten starts for each team. Treat those counts as a baseline for this sample. On your server, take the counts from its export and compare before and after each exercise. A map that starts a pair of players successfully can still run out of usable team positions when the server fills up.

### Turn one CT spawn without moving it

One exported CT block is:

~~~text
{
"origin" "640 160 48"
"angle" "180"
"classname" "info_player_start"
}
~~~

Set `angle` to `90` and preserve the original `origin`. This changes the initial facing direction at one point. GoldSrc reads a nonnegative single `angle` as yaw. You may instead see three values under `angles`, in pitch, yaw, roll order. For an existing `angles` block, edit its middle value. Keep the existing representation and avoid leaving both keys in the same example, since the engine processes the keys from the file. [Angle parsing][angle-parser]

Reload the map and start several rounds as CT. You might spawn elsewhere because the Game DLL chooses among eligible starts. When you get the edited point, compare the view with the baseline. Check that the player is still in the same place and has a useful view rather than facing into an obstruction. The objective here is to verify the change in facing independently of where the player stands.

### Move one existing spawn to a measured point

Use the same CT block to test a position change. Decide what you want to improve. For example, a player who is facing a crowded doorway could start a little farther away on the same flat surface. Walk there upright and measure a candidate player position. A spectator camera position, a point where a shot hit a wall, and the center of a standing player are different coordinates.

This optional AMX Mod X helper prints a live player's origin and the yaw they are looking toward. Compile it with the runtime's matching AMX Mod X compiler and includes. Load it temporarily on the private test server, join a team, stand still at the candidate spot, face the intended direction, and enter `ent_spawn_here` in the **client** console. It reports the measurement without moving the player or editing any file. [AMX Mod X compile and load workflow](../../tutorials/amxx-first-plugin/)

~~~pawn title="ent_spawn_probe.sma"
#include <amxmodx>
#include <fakemeta>

public plugin_init()
{
    register_plugin("Map Entity Spawn Probe", "1.0", "HLDS.run Docs");
    register_clcmd("ent_spawn_here", "PrintSpawnCandidate");
}

public PrintSpawnCandidate(id)
{
    if (!is_user_alive(id))
    {
        client_print(id, print_console, "Join a team and stand at the candidate spawn.");
        return PLUGIN_HANDLED;
    }

    new Float:origin[3], Float:viewAngles[3];
    pev(id, pev_origin, origin);
    pev(id, pev_v_angle, viewAngles);

    new Float:yaw = viewAngles[1];
    if (yaw < 0.0)
    {
        yaw += 360.0;
    }

    client_print(id, print_console, "origin: %.1f %.1f %.1f | yaw: %.1f",
        origin[0], origin[1], origin[2], yaw);
    return PLUGIN_HANDLED;
}
~~~

Use your measured `origin` and yaw in that block. For example, if you measured the three coordinates `608 192 48` and a yaw of `180`, the result would have the following shape. The numbers are an illustration of the edit, not a tested spawn location on the stock map.

~~~text
{
"origin" "608 192 48"
"angle" "180"
"classname" "info_player_start"
}
~~~

Stand upright when measuring and keep enough clearance for the standing player hull and neighboring players. A point against a wall or under a low beam can still cause problems even when the class and syntax are correct. Leave enough distance from existing starts. A position on the other side of a moving door can trap a player on round start. If you want to inspect a point programmatically before spawning, use a standing hull trace on the test server. [Check hull clearance](../amxx-check-hull-clearance/)

Test on a fresh map load and on subsequent rounds. Compare the candidate and the neighboring starts. Watch the spawn result through a full round start with multiple players or bots, including a player occupying a nearby start. The normal selector considers nearby players and can fall back to an occupied point when it runs out of eligible starts. Merely seeing a new block in the file does not establish that the selector used it. [Spawn eligibility and fallback][spawn-eligibility]

### Add a T spawn, then remove a different one

On the sample BSP, the Terrorist spawn at `96 2816 384` is an example of a block you can use as a template:

~~~text
{
"origin" "96 2816 384"
"angle" "315"
"classname" "info_player_deathmatch"
}
~~~

Duplicate a simple block of the correct team class and put the copy after the existing spawn blocks. Edit the new block to use a distinct position you measured yourself, and set its facing direction. For example, a measurement of `160 2752 384` with yaw `270` would produce the block below. These illustrative coordinates demonstrate the format. Use a candidate you checked in your own game.

~~~text
{
"origin" "160 2752 384"
"angle" "270"
"classname" "info_player_deathmatch"
}
~~~

Keep the original in place for the first test. If the source block has a `targetname` or other keys beyond position, angle, and class, inspect those dependencies before copying. Two blocks at the same origin do not supply two separate places for players to stand.

On the checked map, adding one T block brings the file inventory from ten to eleven T points while the CT count stays ten. Reload and verify the new point first. Then, if the goal is to replace a problematic old point, delete that old block using its class and original coordinates. For example, removing the T block at `96 2816 384` after adding and checking its replacement brings the T inventory back to ten. If your goal is an extra start, leave the original and retain the eleven T points. Additions and removals are separate decisions, so test them separately.

Check spawn positions at the population you actually expect. Test both teams, player clearance, facing direction, paths out of spawn, immediate line of sight to the other team, and whether players can buy where expected. In maps without explicit `func_buyzone` volumes, the Game DLL can infer buying areas near team spawns. Moving a spawn can therefore affect more than the first frame of the round. [Buy-zone lookup in ReGameDLL_CS][buy-zone]

You can count exact team class lines before loading the file. This shell check assumes the exported format with one key-value pair per line. Run it against both the baseline and the edited file. The result tells you how many declarations are present. It still takes a map load to see how many starts are usable under your game rules.

~~~sh
grep -Ec '^[[:space:]]*"classname"[[:space:]]+"info_player_start"[[:space:]]*$' maps/cs_assault.ent
grep -Ec '^[[:space:]]*"classname"[[:space:]]+"info_player_deathmatch"[[:space:]]*$' maps/cs_assault.ent
~~~

## Example 4. Remove one hostage, then remove them all

Use a fresh baseline override of `cs_assault` for this exercise so that spawn changes cannot explain changes in round behavior. The checked BSP of CryptR's [`cs_assault`][map-assault] contains four `hostage_entity` blocks. One of them starts at `-1056 2592 336`.

~~~text
{
"origin" "-1056 2592 336"
"skin" "0"
"model" "models/hostage.mdl"
"angle" "270"
"classname" "hostage_entity"
}
~~~

To start, delete just this block. Leave the other three hostages and all non-hostage blocks untouched. Reload, confirm the opening log names `maps/cs_assault.ent`, and inspect the hostage room. The selected hostage should be gone and the remaining three should still be there.

Test a rescue as a CT before going further. Lead one of the remaining hostages from the room through the route you expect to use. Check that the hostage follows, can reach the rescue area, and is credited when it arrives. Test whether the number required to win has changed under your server's rescue settings. ReGameDLL_CS counts actual `hostage_entity` instances when evaluating the rescue win condition and considers the configured rescue ratio when that feature is available. Reducing the number of NPCs can change how many rescues are required. [Hostage rescue round-end check][hostage-rules]

For a custom no-hostage variant, remove each remaining `hostage_entity` block as a separate entity. In this BSP the other three origins are `-992 2592 336`, `-736 2720 336`, and `-800 2720 336`. Find them in the export and check the class before deleting. Other maps may have explicit `func_hostage_rescue` volumes or `info_hostage_rescue` markers. Removing the NPCs and removing rescue areas are separate edits. With the checked BSP, neither rescue class appears in the export. In that case the hostage code can fall back to proximity to a CT start. If you also move the CT starts, retest where the remaining hostages can be rescued. [Fallback rescue-area handling][rescue-area]

With zero hostages the rescue condition cannot produce a hostage-rescue win in the pinned Game DLL. Ordinary round-end rules such as elimination and the timer still need testing on your server. To validate a no-hostage configuration, check an elimination, let a round reach its time limit, and confirm the next round starts with both teams in valid positions. Also check any installed plugins that count rescues or decide round winners. The server can have its own rules in addition to the base Game DLL. [Hostage rescue round-end check][hostage-rules]

The doors, brushes, and camera controls should still work because those blocks stayed in the override. An empty hostage room demonstrates the removal. It does not establish that the rest of the map works. Check access to the room from both sides and use its doors and nearby buttons. Compare with the baseline before combining the removal with a spawn or weapon experiment.

## Example 5. Follow a camera's target before moving it

The same `cs_assault` sample contains a camera named `cam1`. Its `target` is `cam1_targ`, which names a separate `info_target` at `-320 1984 256`. To change where this camera looks, keep its own block and move the target marker. The fragment below is the marker from the checked export.

~~~text
{
"origin" "-320 1984 256"
"targetname" "cam1_targ"
"classname" "info_target"
}
~~~

Search for `cam1_targ` in the complete file before editing. There is a reference in the camera block and a definition in the marker block. Use the existing coordinates to identify the marker, then replace its `origin` with a measured position in the area you want the camera to frame. Keep the `targetname` so the camera still resolves it. In this example you can leave the camera's own `origin`, speed, and timing alone.

Reload and activate the camera from the same control you used on the unmodified map. Confirm that the camera viewpoint remains in place and the line of sight changes toward the new marker, then confirm normal player control returns. ReGameDLL_CS resolves a camera's target by name and aims the camera toward that entity while the view is active. If you remove a marker, inspect all consumers of its name and test each affected interaction. The marker may be invisible in play even though removing it changes a door, camera, or trigger sequence. [Camera target resolution][camera]

## Diagnose a failed edit and roll it back

When a result surprises you, check three things in order. First, confirm that you loaded the intended map and that the engine opened its `.ent` file. Second, inspect the diff against the export to check that you changed the intended blocks and kept the rest. Third, verify what happened in game. That sequence separates file selection, entity parsing, and gameplay behavior, so that a missing log message does not send you into Game DLL or plugin debugging too early.

| Symptom | First check |
| --- | --- |
| Mode `2` produces no file | Confirm the active mod directory, exact current map name, and write permissions. |
| `Using default entities...` on an edited load | Confirm the map's `.ent` exists at the expected relative path and is readable by the server process. |
| Custom-file message followed by an entity parse error | Compare quotes and braces against the export, including the blocks before the error. Restore the last working copy before continuing. |
| Custom-file message but nothing changed | Identify the entity by class and position, and check whether a plugin rewrites it or creates another copy. |
| One player spawns normally and a full team does not | Check usable point counts, separation between positions, the player hull, and the server's spawn system. |
| A rescue or camera behaves differently | Search for linked entities and test the full sequence from the trigger to its visible result. |

To roll back on the next map load, set `sv_use_entity_file 0` and reload. This ignores overrides for **all** maps while the cvar stays at zero. To revert only one map on a server that uses other overrides, move that map's edited file out of `maps/` or restore its previous override, then reload with mode `1`. Keep the edited and baseline copies outside the active path so you can compare them later. Persist the cvar through a startup setting that runs before the relevant map loads, and verify it after a full server restart.

For deployment, record which BSP the override came from. A checksum is useful when two servers ship maps under the same name. The inspected `$2000$.bsp` has SHA-256 `43bd7ebd34bca995e2af68a7cef3bf5f86c8e703372b89447d6b4ebea4ee1793`. The inspected `cs_assault.bsp` has SHA-256 `2457e165671e3830ec91471dea6f471440747cbb4b1fa1b6a85cddc30adb3648`. If you replace a BSP, export the new map again and reapply the relevant changes, especially where a block references a brush model. Keep the unmodified export as the comparison point for the next update.

[loader]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L6549-L6598
[parser]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_edict.cpp#L331-L389
[angle-parser]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_edict.cpp#L251-L284
[armoury-enum]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.h#L79-L103
[armoury-spawn]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.cpp#L2513-L2616
[armoury-keys]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.cpp#L2827-L2853
[team-spawns]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L5546-L5645
[spawn-eligibility]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L5436-L5531
[buy-zone]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L7009-L7045
[hostage-rules]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L1470-L1511
[rescue-area]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/hostage/hostage.cpp#L416-L449
[camera]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2321-L2420
[map-2000]: https://all-cs.ru/cs16/maps/aim/2000.html
[map-assault]: https://gamekill.cz/cstrike/maps/
