---
title: How GoldSrc decides which map files to download
description: See what maps/<map>.res, typed precaches, and FastDL each do, and find the missing step when a clean client cannot download a map asset.
---

A file can be on the server and still be missing for players. GoldSrc needs a reason to announce the file for the current map. FastDL changes where a client can fetch an announced file; it does not scan the download host for assets.

This distinction is most useful when a mapper ships an extra file that the game does not discover by itself, or when a plugin tries to use a sound or model that players already have on disk.

## One resource list, different types of entry

The engine builds the resource list during map startup. The list includes entries from model and sound precache tables as well as generic files. It sends resource information to clients during sign-on. When configured, it also sends the FastDL base URL. These are separate pieces of information: *what files this map needs* and *where to fetch them*.

```mermaid
sequenceDiagram
    accTitle: Resource declaration and delivery in GoldSrc
    accDescr: The map and plugins register resources on the game server. The game server tells the client what files are needed and may provide a FastDL URL. The client can then ask FastDL for a missing file.
    participant M as Map and plugins
    participant S as Game server
    participant C as Client
    participant F as FastDL host
    M->>S: Declare generic files and precache models and sounds
    S->>S: Build the map resource list
    C->>S: Connect
    S->>C: Send resource list and optional FastDL URL
    opt Missing file and HTTP downloads enabled
        C->>F: Request the declared file path
        F-->>C: Return the file or an HTTP error
    end
```

[ReHLDS resource-list construction](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5658-L5729) shows separate passes for generic files, sounds and models. [Resource serialization](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L1205-L1242) shows where the download URL is written separately. These links describe the pinned ReHLDS implementation, not a promise that every client handles download errors the same way.

## What a map's .res file does

The engine derives the filename from the active BSP: `maps/de_example.bsp` has the companion `maps/de_example.res`. Add mod-relative paths for extra client files not otherwise declared. For example, an overview might need these two files if the game does not register them automatically:

```text title="maps/de_example.res"
overviews/de_example.txt
overviews/de_example.bmp
```

This is an illustrative resource list, not a download package. The files need to exist under the active mod directory. If you use FastDL, mirror the same paths and letter case under its root. With a base URL of `https://downloads.example.invalid/cstrike/`, the bitmap belongs at `https://downloads.example.invalid/cstrike/overviews/de_example.bmp`. Do not put an absolute URL or another `cstrike/` prefix in the manifest.

Check what the engine registers before adding entries: ReHLDS has [its own overview discovery](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5507-L5518), so it can already pick up the example files. The [map manifest loader](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5558-L5597) derives the filename and checks the paths before handing accepted entries to the [generic precache](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5638-L5655).

## Downloaded does not mean playable

- **Wrong:** Add `sound/hldsrun/ready.wav` to the map manifest and assume [emit_sound](/docs/reference/amxx/amxmodx/emit_sound/) can play it. A generic download entry does not add the sample to the engine's sound table. The client can have the bytes while the game server still cannot resolve the sample for playback.
- **Right:** If the plugin emits the WAV, register `hldsrun/ready.wav` with [precache_sound](/docs/reference/amxx/amxmodx/precache_sound/) in `plugin_precache`. Use that same sound-relative sample at playback. See the [positional sound guide](/docs/guides/goldsrc-emit-sound-cues/) for the complete plugin.
- **Same distinction for models:** Register a model or sprite used as an entity model with [precache_model](/docs/reference/amxx/amxmodx/precache_model/). Use [precache_generic](/docs/reference/amxx/amxmodx/precache_generic/) for download-only files, not as a substitute for the typed precache.

ReHLDS [looks up a sound before writing its sound message](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L758-L776). Registering the same asset as both generic and typed usually adds no value; fixed ReHLDS builds [skip a generic addition when the typed entry is already known](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L1483-L1502). Do not rely on every engine build or registration order deduplicating the same way.

## Diagnose the step that failed

| What you see | Check next |
| --- | --- |
| The file opens by direct HTTP URL, but a clean client never asks for it. | Check the active map's resource declaration and the client's downloads settings. An HTTP 200 on its own says nothing about the map's resource list. |
| FastDL logs show a request and a 404. | Compare the exact requested path and case with the FastDL copy. Check for an extra mod-directory prefix or a different root. |
| The file downloads but a plugin cannot emit the sound or use the model. | Check the typed precache and the identifier used at runtime. Republishing the same file on FastDL will not register it. |
| Only returning players can hear or see the asset. | Retest with a client that does not already have the custom file. A cached copy can hide a broken download path. |

Make one change at a time: start a fresh test map after editing its declaration, connect a clean client without the custom file, and compare the server console, client console and FastDL access log. That separates a missing declaration from a failed transfer or a runtime lookup.

See also [what GoldSrc client file checks can tell you](../goldsrc-client-file-consistency/) for the separate question of checking files a client reports.
