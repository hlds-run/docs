---
title: Keep FM_AddToFullPack cheap
description: Cache settings, reject irrelevant viewers and entities early, and unhook a GoldSrc per-viewer effect when no one uses it.
---

Use this guide if your AMX Mod X plugin really needs to change an entity **for one viewer**. If the change is the same for everyone, update the entity when its state changes instead of hooking `FM_AddToFullPack`.

A hook can run for each candidate entity while building a recipient’s snapshot. The count depends on which clients get snapshots and which candidates are examined. It is not a fixed 32 calls per entity, and a call does not imply the entity or a changed field was sent. See [the ReHLDS candidate loop][rehlds-pack].

## Move decisions out of the hook

**Don't** read a ConVar, search for entities by classname, compare strings, or recalculate team relationships on every candidate. A `get_pcvar_num` call is cheaper than finding a ConVar by name, but it is still a native call. A per-recipient callback multiplies anything you do inside it.

**Do** update state when its source changes. Bind a scalar ConVar to a Pawn cell; refresh eligibility when a player opts in, changes team, or disconnects. If only a few entities use an effect, track their identity when they are created and clear it before the index is reused. Use `player` from the hook when the effect only applies to player entities. Leave the hot path with simple checks and only the outgoing writes that actually apply.

~~~mermaid
flowchart LR
  accTitle: Config and player changes control whether the snapshot hook runs
  A["Config or viewer changes"] --> B{"Enabled and someone opted in?"}
  B -->|No| C["Unregister this forward"]
  B -->|Yes| D["Reject non-targets and non-viewers first"]
  D --> E["Write only this outgoing state"]
~~~

## Try it: a per-viewer glow

On a private test server with AMX Mod X 1.10 and Fakemeta, the first viewer runs `fullpack_preview` in their client console. Another player should glow for that viewer, not for a second viewer who hasn't opted in. Run the command again to opt out. Set `fullpack_preview_enabled 0` in the server console to disable the effect for everyone.

The mask is one Pawn cell because the example is for GoldSrc’s 32 player slots. Map slots **1–32** to bits **0–31**: slot 32 uses the sign bit, so test a mask with `!= 0`, not `> 0`. Do not use the same mask for arbitrary edict indexes. If a normal Boolean array is clearer and you do not need a compact membership set or an empty-set test, use the array; the bitmask is not a performance guarantee. For its operators, see [combine Pawn bit flags](../amxx-pawn-bit-flags/).

~~~pawn title="fullpack_preview.sma"
#include <amxmodx>
#include <fakemeta>

public stock const PluginName[] = "FullPack viewer preview";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-optimize-add-to-full-pack/";
public stock const PluginDescription[] = "Apply and clean up a per-viewer packet preview.";

const FULLPACK_POST = 1;
const PREVIEW_GLOW_AMOUNT = 16;
new const PREVIEW_COLOR[3] = { 75, 190, 255 };

new g_enabled;
new g_viewers;
new g_fullPack;

public plugin_init() {
    new enabled = create_cvar("fullpack_preview_enabled", "1");
    bind_pcvar_num(enabled, g_enabled);
    hook_cvar_change(enabled, "OnEnabledChanged");
    register_clcmd("fullpack_preview", "TogglePreview");
}

public OnConfigsExecuted() {
    SyncFullPackHook();
}

public OnEnabledChanged(pcvar, const oldValue[], const newValue[]) {
    SyncFullPackHook();
}

public TogglePreview(id) {
    if (id >= 1 && id <= MAX_PLAYERS && is_user_connected(id)) {
        g_viewers ^= ViewerBit(id);
        SyncFullPackHook();
    }
    return PLUGIN_HANDLED;
}

public client_putinserver(id) {
    ClearViewer(id);
}

public client_disconnected(id) {
    ClearViewer(id);
}

stock ClearViewer(id) {
    g_viewers &= ~ViewerBit(id);
    SyncFullPackHook();
}

stock ViewerBit(id) {
    return 1 << (id - 1);
}

stock SyncFullPackHook() {
    if (g_enabled && g_viewers != 0) {
        if (!g_fullPack) {
            g_fullPack = register_forward(FM_AddToFullPack, "OnFullPackPost", FULLPACK_POST);
        }
    } else if (g_fullPack) {
        unregister_forward(FM_AddToFullPack, g_fullPack, FULLPACK_POST);
        g_fullPack = 0;
    }
}

public OnFullPackPost(es, index, entity, host, hostFlags, player, pSet) {
    if (!player || entity == host || host < 1 || host > MAX_PLAYERS) {
        return FMRES_IGNORED;
    }
    if (!(g_viewers & ViewerBit(host)) || !get_orig_retval()) {
        return FMRES_IGNORED;
    }

    set_es(es, ES_RenderFx, kRenderFxGlowShell);
    set_es(es, ES_RenderAmt, PREVIEW_GLOW_AMOUNT);
    set_es(es, ES_RenderColor, PREVIEW_COLOR);
    return FMRES_IGNORED;
}
~~~

`SyncFullPackHook` runs outside FullPack. This avoids dispatching into this Pawn callback when disabled or when no viewer requests it. It does not stop the engine building snapshots or remove other plugins’ hooks. In the pinned AMX Mod X build, [the ConVar manager updates bindings before running change callbacks][amxx-cvar]; the initial binding supplies the starting value and `OnConfigsExecuted` reconciles after the map’s configs.

The first check uses the supplied player flag and ignores the viewer’s own entity. The next check rejects an unselected viewer before calling `get_orig_retval()`. That value is the [original Game DLL result][amxx-post], **not** a composite result that includes other plugins’ overrides. This example does not try to include an excluded entity, change PVS, or compete with another plugin writing the same render fields. Use a clean test server first. Compare with [Psycrow’s Lifebar][lifebar], which also avoids registering FullPack when its viewer filters are unused, although its activation rule is different.

## When a native module is worth testing

[Garey Akhmetshin’s AddToFullPack Manager](../../reference/addtofullpack-manager/) is an alternative when a plugin applies overrides that **change less often than snapshots are built**. For example, set a viewer-specific marker color when the viewer’s role changes, not every time the marker is packed. Pawn calls `fullpack_set` for the viewer, entity and field; the module copies the value and [applies it from a C++ post-hook](https://github.com/Garey27/addtofullpack_manager/blob/c83d11d80fccc137c49faed7dee7747e6f16e103/addtofullpack_manager/addtofullpack_manager/src/main.cpp#L282-L309). This removes the need for your Pawn callback for those overrides, not the engine’s pack work or necessarily any network traffic. The module still does lookup work and [registers its hooks at attach](https://github.com/Garey27/addtofullpack_manager/blob/c83d11d80fccc137c49faed7dee7747e6f16e103/addtofullpack_manager/addtofullpack_manager/src/main.cpp#L775-L791), including separate movement, trace and collision hooks.

Treat rules as shared, indexed by viewer and target slot, rather than as per-plugin or per-connection state. Remove your rules with `fullpack_unset` when they expire or before a target index can be reused. In 1.1.0, [`fullpack_reset_all(id)`](https://github.com/Garey27/addtofullpack_manager/blob/c83d11d80fccc137c49faed7dee7747e6f16e103/addtofullpack_manager/addtofullpack_manager/src/main.cpp#L723-L749) clears the top-level entries keyed by that ID, not rows in other viewers’ tables that point at it. Verify the same behavior and compare frame timing on your own stack before replacing a small Pawn hook that already exits cheaply and unregisters when idle.

## Verify the savings without losing the effect

1. On a private server, check two viewers and one target. Toggle only the first viewer’s preview: only that viewer should see the extra glow. Reconnect in the same slot and make sure the opt-in is gone. Disable and re-enable the server ConVar with an opted-in viewer connected; this example preserves their choice during disable.
2. Compare the original and revised implementations with **the same effect enabled**, map, client count, camera positions and rate settings. Count hook entries and branches reaching `set_es` in a short benchmark run, with totals printed after the run. Don't log or call a timer on every invocation just to measure a cheap callback.
3. Separately compare active and idle states. With no opt-ins, this plugin should get **zero** FullPack callbacks; that is not zero engine pack calls. For server cost, take several matched [frame-stability measurements](../goldsrc-measure-server-frame-stability/) and compare p95/p99 and sample counts. For network cost, check [client traffic](../goldsrc-compare-client-traffic/) independently. A smaller Pawn workload does not by itself mean fewer bytes on the wire.

For the pre/post and visibility rules behind this example, read [how GoldSrc packs an entity for each viewer](../../concepts/goldsrc-addtofullpack-per-viewer/).

[rehlds-pack]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L4847-L4919
[amxx-post]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/forward.cpp#L761-L774
[amxx-cvar]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CvarManager.cpp#L70-L108
[lifebar]: https://github.com/Next21Team/Lifebar/blob/7bb0cdb0996a2402ac2fdba6c1e8179fe5eb4400/addons/amxmodx/scripting/next21_lifebar.sma#L210-L237
