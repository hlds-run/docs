---
title: Stop a custom AMX Mod X forward from re-entering itself
description: Publish a synchronous revision notification, bound nested requests, and test the publisher and listener without risking recursive dispatch.
---

A map service finishes updating a cache and tells other plugins the new revision. One listener decides to request another refresh from inside its notification handler. That's **re-entry**: the first notification hasn't unwound, but execution has reached the publisher again. If each nested request dispatches again, this can snowball without waiting for another server frame.

This guide uses a notification contract for AMX Mod X 1.10.0.5490: publish one already-committed revision at a time, reject nested requests explicitly, and let the next independent request proceed. It does not silently queue work or interpret callbacks as votes.

## 1. Give the publisher one entry point

Use a single scalar `FP_CELL` revision and `ET_IGNORE`, because the response from a listener is not part of this notification API. Expose one entry point so callers don't bypass the guard.

~~~pawn title="bounded_refresh.sma"
#include <amxmodx>

enum RefreshStatus
{
    Refresh_Unavailable,
    Refresh_Busy,
    Refresh_Failed,
    Refresh_Sent
};

new g_refreshForward = -1;
new bool:g_dispatching;

public plugin_natives()
{
    register_native("hldsrun_doc_refresh", "native_refresh");
}

public stock const PluginName[] = "Bounded refresh publisher";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-bound-reentrant-forward/";
public stock const PluginDescription[] = "Publish a refresh forward with a re-entry guard.";

public plugin_init()
{
    g_refreshForward = CreateMultiForward("hldsrun_doc_on_refresh",
        ET_IGNORE, FP_CELL);
    register_srvcmd("hldsrun_doc_refresh_probe", "command_refresh_probe");
}

public native_refresh(plugin, params)
{
    if (params != 1)
    {
        return _:Refresh_Failed;
    }

    return _:publish_refresh(get_param(1));
}

public command_refresh_probe()
{
    new RefreshStatus:status = publish_refresh(42);
    server_print("[refresh publisher] status: %d", _:status);
    return PLUGIN_HANDLED;
}

stock RefreshStatus:publish_refresh(revision)
{
    if (g_dispatching)
    {
        return Refresh_Busy;
    }
    if (g_refreshForward == -1)
    {
        return Refresh_Unavailable;
    }

    g_dispatching = true;
    new ignored;
    new succeeded = ExecuteForward(g_refreshForward, ignored, revision);
    g_dispatching = false;
    return succeeded ? Refresh_Sent : Refresh_Failed;
}

public plugin_end()
{
    // AMXX owns global forward storage until map teardown.
    g_refreshForward = -1;
}
~~~

- Treat `-1` as “no forward.” Handle `0` is possible; the [forward registry](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CForward.cpp#L402-L414) encodes global forwards with non-negative IDs starting at zero.
- Set the busy flag **before** calling [`ExecuteForward`](../../reference/amxx/amxmodx/ExecuteForward/). Clear it on the common path before interpreting the result. A failed dispatch must not leave the publisher permanently busy.
- `ExecuteForward` has two result channels: the native's success value and an output parameter for the forward's result. The sample intentionally ignores the latter. Success here means the dispatch call accepted the forward, not that anyone subscribed or completed a refresh. Do not equate it with an acknowledgment.
- Register once in `plugin_init` and invalidate the local handle in `plugin_end`. On this pinned build, [the implementation of `DestroyForward`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L4298-L4306) destroys only **single-plugin** forwards, despite the broader include comment. The engine [clears global forwards at map teardown](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L769-L793). Don't create a new global handle on every dispatch or expose it to listeners.

The [pinned native](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L4233-L4297) calls the registry before returning, and the [pinned dispatch loop](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CForward.cpp#L40-L155) calls each executable subscriber in that loop. The busy flag protects that synchronous interval; it isn't a rate limiter for independent requests in later frames.

## 2. Try a listener that deliberately re-enters

~~~pawn title="refresh_listener.sma"
#include <amxmodx>

native hldsrun_doc_refresh(revision);

public stock const PluginName[] = "Refresh re-entry probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-bound-reentrant-forward/";
public stock const PluginDescription[] = "Try a nested refresh and observe the publisher guard.";

public plugin_init()
{
}

public hldsrun_doc_on_refresh(revision)
{
    new nestedStatus = hldsrun_doc_refresh(revision);
    server_print("[refresh listener] revision %d, nested status %d",
        revision, nestedStatus);
    return PLUGIN_CONTINUE;
}
~~~

Compile both files and add both builds to the active plugin list on a **private** test server. Keep the publisher listed before the listener. Reload the map and verify both plugins started. Run `hldsrun_doc_refresh_probe` twice, from the server console. Each command should result in one pair of lines:

~~~text
[refresh listener] revision 42, nested status 1
[refresh publisher] status: 3
~~~

`1` is `Refresh_Busy`: the nested request was not sent. `3` is `Refresh_Sent`: the outer dispatch returned successfully. The second command should produce exactly one more pair. Don't disable the guard to see how far the stack can go.

![Standalone Pawn VM output shows a nested request rejected with status 1, an injected dispatch failure returning status 2, and a later request succeeding with status 3.](../../../assets/amxx-bounded-forward-probe.webp)

*The exact two compiled Pawn examples ran in a standalone 32-bit VM with test shims for forward registration and dispatch. The harness called the listener synchronously, injected a failure, and checked that the publisher stops using its valid zero-valued handle after shutdown. This is not a live AMXX server trace.*

## 3. Keep the notification bounded when you extend it

Commit the producer's state **before** publishing its revision, and treat listeners as observers. Pass a revision or a small immutable value instead of exposing an ownership-sensitive handle. If nested requests must be retained, replace the explicit busy response with **one** pending latest revision and drain it later at a documented boundary, with a work limit; never loop while callbacks keep adding jobs. Surviving an arbitrary VM fatal error is outside the guard's contract.

For multiple publishers, decide who owns the global function name and status values before shipping a shared include. Use [`CreateMultiForward`](../../reference/amxx/amxmodx/CreateMultiForward/) when all matching subscribers are intended. If you deliberately target one chosen plugin instead, use [`CreateOneForward`](../../reference/amxx/amxmodx/CreateOneForward/); its different scope does not by itself remove re-entry.
