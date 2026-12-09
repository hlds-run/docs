---
title: Make your first engine and Game DLL calls in Pawn
description: Compare four read-only AMX Mod X calls and find whether each result arrives as a return value or an output argument.
---

Build one console command that asks the GoldSrc engine for a direction's yaw, the Game DLL for its description, and a player entity whether it is alive. These calls don't move the player or change the game state. Start with the compiler and private test server from [Your first AMX Mod X plugin](../amxx-first-plugin/).

## Save and compile the plugin

Save the complete file as `layer_probe.sma`.

```pawn playground title="layer_probe.sma"
#include <amxmodx>
#include <fakemeta>
#include <fakemeta_stocks>
#include <hamsandwich>


public stock const PluginName[] = "Layer probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-first-engine-and-game-dll-calls/";
public stock const PluginDescription[] = "Compares an engine yaw call with its stock and prints the Game DLL description.";

public plugin_init()
{
    register_clcmd("amxx_layers", "CmdInspectLayers");
}

public CmdInspectLayers(id)
{
    if (!is_user_connected(id))
        return PLUGIN_HANDLED;

    new Float:direction[3] = {0.0, 1.0, 0.0};
    new Float:engineYaw;
    new Float:stockYaw;

    engfunc(EngFunc_VecToYaw, direction, engineYaw);
    EF_VecToYaw(direction, stockYaw);

    new gameDescription[64];
    dllfunc(DLLFunc_GetGameDescription, gameDescription, charsmax(gameDescription));

    client_print(id, print_console, "[layers] yaw: engine %.1f, stock %.1f", engineYaw, stockYaw);
    client_print(id, print_console, "[layers] game: %s", gameDescription);

    if (IsHamValid(Ham_IsAlive))
    {
        new alive = ExecuteHam(Ham_IsAlive, id);
        client_print(id, print_console, "[layers] alive: %d", alive ? 1 : 0);
    }
    else
    {
        client_print(id, print_console, "[layers] Ham_IsAlive is unavailable for this game");
    }

    return PLUGIN_HANDLED;
}
```

From the scripting directory, run `./amxxpc layer_probe.sma` on Linux or `amxxpc.exe layer_probe.sma` on Windows. The build should end with `Done.` and produce `layer_probe.amxx`.

*The output is from compiling this exact file. It does not show the plugin running on a server.*

## Compare the results

Install `layer_probe.amxx` on your private test server. Join the server, open **your game client's console**, and run `amxx_layers`. The plugin checks for a connected client and prints to that client's console, not the dedicated server console.

Look for two yaw values that agree and a description from your game's DLL. The direction in the example points along positive Y; both yaw values should be `90.0`. That's the angle returned in the [pinned ReHLDS implementation](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L237-L247). If Ham supports the method on your server, expect `1` when the game considers your player alive and `0` otherwise. If the method is not configured for the game, you get a message instead. Change the direction to `{1.0, 0.0, 0.0}`, rebuild, and reload: both yaw values should now be `0.0`. The description isn't affected by the vector.

## Find where each answer went

| Call | What it asks | Where to read the answer |
| --- | --- | --- |
| [`engfunc(EngFunc_VecToYaw, ...)`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_vectoyaw) | Ask the engine to convert a direction into a yaw angle. | Read `engineYaw`. For this selector, Fakemeta writes the C routine's `float` into a Pawn output argument; the native call itself returns a status. |
| [`EF_VecToYaw(...)`](../../reference/amxx/fakemeta_stocks/EF_VecToYaw/) | Call the same engine routine through a Pawn stock (a helper from an include). | Read `stockYaw`. This helper names and tags the `Float:` arguments so you're not relying on the variadic `engfunc()` signature alone. It doesn't change where the angle is returned. |
| [`dllfunc(DLLFunc_GetGameDescription, ...)`](../../reference/amxx/fakemeta_const/enum-L134/#dllfunc_getgamedescription) | Ask the Game DLL for its description of the current game. | Read `gameDescription`. Fakemeta copies the text into your buffer; use `charsmax()` so there's room for the string terminator. The C routine's string pointer isn't a Pawn string return value. |
| [`ExecuteHam(Ham_IsAlive, id)`](../../reference/amxx/ham_const/Ham/#ham_isalive) | Call a virtual method on the player's game object. | Read the return value as true/false. [`IsHamValid()`](../../reference/amxx/hamsandwich/IsHamValid/) checks whether Ham has the method configured for this game. |

The selectors like `EngFunc_VecToYaw` are names for particular operations, not functions you call directly. The `any:...` in the [`engfunc()`](../../reference/amxx/fakemeta/engfunc/) and [`dllfunc()`](../../reference/amxx/fakemeta/dllfunc/) declarations means the rest of the arguments vary by selector. A C return type on a selector page doesn't tell you what the Pawn wrapper returns. Look for an output argument or a buffer before assuming you can assign the result of the call.

Use a stock when you've checked that it wraps the operation you need with useful parameter tags. Don't substitute one by name alone. In this build, for example, the [`DF_GetGameDescription()` stock](../../reference/amxx/fakemeta_stocks/DF_GetGameDescription/) does not pass the output buffer and length required by the [Fakemeta implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/dllfunc.cpp#L179-L184); use the raw call shown above instead. For ordinary plugin logic that only needs the player's alive state, prefer [`is_user_alive()`](../../reference/amxx/amxmodx/is_user_alive/). The Ham call here is to learn how an entity method is invoked, not to replace the simpler API.

[GoldSrc server layers](../../concepts/goldsrc-server-plugin-layers/) shows where these calls go. [`ExecuteHam()`](../../reference/amxx/hamsandwich/ExecuteHam/) calls a method now; [`RegisterHam()`](../../reference/amxx/hamsandwich/RegisterHam/) instead registers your Pawn callback to observe or modify future calls. This tutorial doesn't install any hooks.

Next: [read results from Fakemeta and Ham hooks](../../guides/amxx-fakemeta-ham-returns/). You will compare an output buffer, a game result, and a hook decision in the same plugin.
