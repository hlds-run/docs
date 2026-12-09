---
title: Observe a player joining with Fakemeta
description: Register one post forward, log a client slot on entry, and see how FMRES_IGNORED leaves the Game DLL call alone.
---

Build a plugin that writes one server-console line each time a real client enters the game. You'll register an observer for a Game DLL call instead of invoking it yourself. Start with the private test server and installation steps from [Your first AMX Mod X plugin](../amxx-first-plugin/). The example targets AMX Mod X 1.10.0.5490 with Fakemeta loaded.

## 1. Register the observer

Save the complete file as `join_observer.sma`.

~~~pawn playground title="join_observer.sma"
#include <amxmodx>
#include <fakemeta>

public stock const PluginName[] = "Join observer";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-first-fakemeta-forward/";
public stock const PluginDescription[] = "Logs when a client enters the server without changing game state.";

public plugin_init()
{
    register_forward(FM_ClientPutInServer, "OnClientEntered", 1);
}

public OnClientEntered(id)
{
    server_print("[join-observer] Game DLL handled client slot %d", id);
    return FMRES_IGNORED;
}
~~~

[`register_forward()`](../../reference/amxx/fakemeta/register_forward/) takes a selector, the name of a public Pawn callback, and a pre/post flag. The selector [`FM_ClientPutInServer`](../../reference/amxx/fakemeta_const/enum-L398/#fm_clientputinserver) supplies one argument, the client slot. The final `1` runs the observer **after** the Game DLL handles the call on a normal join. Use pre (the value `0`) when you need to observe what went into a call before the Game DLL processes it. This exercise needs post because it logs that processing has finished.

[`FMRES_IGNORED`](../../reference/amxx/fakemeta_const/macros-the-actual-return-value-of-the-function-use-these-instead-of-L29/#fmres_ignored) tells Fakemeta that your hook makes no change to the original call or its result. It does not say whether the player joined successfully; it's the hook's instruction to Fakemeta. Don't return a console command's `PLUGIN_HANDLED` or switch to `FMRES_SUPERCEDE` for logging.

~~~mermaid
sequenceDiagram
    participant Engine as GoldSrc engine
    participant Game as Game DLL
    participant Pawn as Pawn post observer
    Engine->>Game: ClientPutInServer(slot)
    Game-->>Engine: Normal call completes
    Engine->>Pawn: Fakemeta post with slot
    Pawn-->>Engine: Log once and return FMRES_IGNORED
~~~

## 2. Join twice and check the server console

1. Compile the file with AMX Mod X 1.10.0.5490. Install the resulting `join_observer.amxx` on your private server and change maps to load it.
2. Run `amxx plugins` in the server console and check that **Join observer** is running. Connect with a real game client. Look at the **server** console, not the client console. On an empty server the slot is often `1`; use the actual slot from your run.
3. Disconnect and reconnect. Expect one new line for that client entry, not a stream while you play. The slot may be reused, so it isn't a unique account or session ID.

Expected line, shown for slot `1`:

~~~text
[join-observer] Game DLL handled client slot 1
~~~

If nothing appears, first check that the map loaded the plugin and that Fakemeta is available in `amxx modules`. A successful compile alone cannot check that the callback runs on your server. Once you see one line per entry, remove the test plugin from `plugins.ini` and reload the map.

Next: [observe a player spawning with HamSandwich](../amxx-first-ham-spawn-hook/). Entry and spawn are separate events; a player can spawn more than once in the same session.
