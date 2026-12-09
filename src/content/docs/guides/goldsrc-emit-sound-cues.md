---
title: Play a positional sound cue in GoldSrc
description: Precache a custom WAV in AMX Mod X, emit it from a player, and diagnose missing downloads, short range, or sounds cutting each other off.
---

Use a positional cue when the location matters: a nearby switch, a picked-up item, or a marker players should be able to hear and locate. This guide makes `/soundcue` emit a short WAV from a living player. It uses only core AMX Mod X 1.10 natives.

## Install the WAV

Put a short, redistributable PCM WAV at `<mod>/sound/hldsrun/ready.wav`. Start with mono, 16-bit PCM at 22,050 Hz. Do not rename an MP3 to `.wav`; the WAV header and encoding matter. If your server uses FastDL, mirror the same file and case at `sound/hldsrun/ready.wav` under the download root. Use forward slashes and exact case on both hosts.

| Operation | Path to pass |
| --- | --- |
| Check the file on the server with `file_exists` | `sound/hldsrun/ready.wav` (relative to the mod root) |
| Register the sample with [precache_sound](/docs/reference/amxx/amxmodx/precache_sound/) | `hldsrun/ready.wav` (relative to `sound/`) |
| Play it with [emit_sound](/docs/reference/amxx/amxmodx/emit_sound/) | The exact same `hldsrun/ready.wav` sample |
| Register a different file type for downloads with [precache_generic](/docs/reference/amxx/amxmodx/precache_generic/) | Full mod-relative path, including `sound/` if applicable; it does not add a sample to the sound table |

## Register once, play on demand

Save this as `nearby_sound_cue.sma`, compile it, add the resulting plugin to `plugins.ini`, and change the map. Only call `precache_sound` from `plugin_precache`; precaching on the first chat command is too late. The example checks the custom asset on disk first and fails the plugin with a useful message in `plugin_init` if the installation is incomplete.

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "Nearby sound cue";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/goldsrc-emit-sound-cues/";
public stock const PluginDescription[] = "Emits a rate-limited WAV cue from a player.";

new const CueSample[] = "hldsrun/ready.wav";
new bool:g_cueReady;
new Float:g_nextCue[MAX_PLAYERS + 1];

public plugin_precache()
{
    new filePath[sizeof CueSample + 6];
    formatex(filePath, charsmax(filePath), "sound/%s", CueSample);
    if (!file_exists(filePath))
    {
        return;
    }

    precache_sound(CueSample);
    g_cueReady = true;
}

public plugin_init()
{
    if (!g_cueReady)
    {
        set_fail_state("Install sound/hldsrun/ready.wav and changelevel");
        return;
    }

    register_clcmd("say /soundcue", "OnSoundCue");
}

public client_disconnected(id)
{
    g_nextCue[id] = 0.0;
}

public OnSoundCue(id)
{
    if (!is_user_alive(id))
    {
        return PLUGIN_HANDLED;
    }

    new Float:now = get_gametime();
    if (now >= g_nextCue[id])
    {
        g_nextCue[id] = now + 2.0;
        emit_sound(id, CHAN_ITEM, CueSample, 0.7, ATTN_NORM, 0, PITCH_NORM);
    }

    return PLUGIN_HANDLED;
}
~~~

The first argument to `emit_sound` is the emitting entity, not a recipient. Other clients can hear this cue according to the engine's sound routing. Do not use this call to play a sound privately to just the player who typed the command.

- **Channel:** Reusing a fixed channel on the same entity can interrupt another sound on that channel. `CHAN_ITEM` suits this example, but check for conflicts with the game and your other plugins. A channel number is not a separate audio bus reserved for each plugin.
- **Volume and attenuation:** Volume scales the sample; attenuation controls how it fades with distance. Start with `ATTN_NORM` and adjust distance behavior separately from volume. No attenuation is not a private playback mode.
- **Pitch:** Keep `PITCH_NORM` for the original rate. Changing pitch does not fix an unsupported file format.
- **Rate limit:** The cooldown is per player, and disconnect resets it so the next player in that slot does not inherit it.

## Test with two clients

1. Start a test map and join with two human clients. Make one of them a clean client without an old copy of `ready.wav` so the test covers delivery, not only local playback.
2. Stand close together and run `/soundcue` from one client. Both should be able to hear it locally when game audio allows it. Then move the listener well away and repeat after two seconds to compare range.
3. Run the command twice quickly: only the first press should emit. Wait two seconds and try again. A dead player should not emit the cue.
4. On the test server, move the file out of the way and change maps. The plugin should report the missing asset and not register the command. Restore the WAV and change maps again.

| Symptom | Check first |
| --- | --- |
| Plugin fails before the command is available | The real file path under the active mod directory, spelling and case. |
| Engine reports the sound was not precached | Check that the engine received the exact same sample string in both natives, without the `sound/` prefix. |
| Existing clients hear it but new clients do not | Check FastDL path, name, permissions, and server/client download settings with a clean client. |
| No sound despite the file being present | Check client audio, then test a short mono PCM WAV exported with the same filename. |
| A cue plays but gets cut off | Test for another sound from the same entity and fixed channel; change one channel at a time. |
| Nearby listeners hear it but distant listeners do not | That's expected for a positional cue; test attenuation before raising volume. |

The [AMX Mod X precache API](https://www.amxmodx.org/api/amxmodx/precache_sound) distinguishes WAV precaching from generic downloads. The [emit_sound API](https://www.amxmodx.org/api/amxmodx/emit_sound) documents channel replacement and the volume, attenuation, flag and pitch constants.
