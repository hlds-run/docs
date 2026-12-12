---
title: Detect one button press in AMX Mod X
description: Use user-command button flags to trigger an action once per press, without treating a held key as repeated input.
---

If holding **Use** places five props instead of one, the callback is probably checking whether the button **is down**, not whether it **just went down**. Use the transition between two commands for one-shot actions. Keep the held-state check for continuous actions, such as dragging an object.

## Sample the button when the command arrives

In `FM_CmdStart`, read `UC_Buttons` with [`get_uc`](../../reference/amxx/fakemeta/get_uc/). Test the `IN_USE` bit rather than comparing the entire mask: several buttons can be down at once.

**Don't** run a one-shot action on `buttons & IN_USE` alone. That condition stays true in every command while Use is held. A time-based cooldown limits how often the action repeats, but it does not turn a hold into a single press.

**Do** remember the last state per player. For an interface that must not react to a key already held when it opens, start disarmed and wait until you observe a release. The example uses that rule from the moment the player joins.

~~~mermaid
stateDiagram-v2
    accTitle: Count one press only after a release
    accDescr: Start disarmed. A released sample arms the detector. A pressed sample fires once and disarms it again. Further held samples do nothing.
    state "Disarmed" as Disarmed
    state "Armed" as Armed
    [*] --> Disarmed: player joins
    Disarmed --> Disarmed: button down, ignore
    Disarmed --> Armed: button up
    Armed --> Armed: still up, wait
    Armed --> Disarmed: button down, fire once
~~~

Reset the state when a player enters the server. If adapting this to a menu or editor mode, reset it **when that interface opens** as well, and sample only while it is active.

~~~pawn title="use_press_demo.sma"
#include <amxmodx>
#include <fakemeta>

new bool:g_useWasDown[MAX_PLAYERS + 1] = {true, ...};

public stock const PluginName[] = "Use press demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-detect-button-press/";
public stock const PluginDescription[] = "React once when the player starts pressing Use.";

public plugin_init() {
    register_forward(FM_CmdStart, "on_cmd_start");
}

public client_putinserver(id) {
    // Don't count a button that is already held when sampling starts.
    g_useWasDown[id] = true;
}

public on_cmd_start(id, command, randomSeed) {
    new bool:isDown = (get_uc(command, UC_Buttons) & IN_USE) != 0;
    new bool:pressed = isDown && !g_useWasDown[id];

    // Update before invoking anything that may change the interface state.
    g_useWasDown[id] = isDown;

    if (pressed) {
        client_print(id, print_console, "New Use press");
    }
    return FMRES_IGNORED;
}
~~~

The initializer `{true, ...}` starts every slot disarmed, including any player already connected if the plugin is loaded mid-map. The join callback still resets a reused slot. See [how Pawn fills arrays with `...`](../../concepts/amxx-pawn-array-initializers/).

This observes input without modifying the command; doors and other normal Use behavior are unaffected. Checking for a new press also doesn't enforce limits like *one vote per player*. Those belong to the action's own state. [Mistrick's graphical Map Manager ballot](../../concepts/amxx-map-manager-graphical-vote/#mouse-motion-without-mouse-coordinates) demonstrates the distinction: its [input handler](https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L487-L522) checks for a new attack press; a separate flag prevents voting again.

## Check the result

On a test server, hold Use for two seconds: expect one console line. Release and press it again while holding Forward: expect exactly one more. If you reuse the pattern for an editor, open it while Use is held: expect no action until you release and press again.
