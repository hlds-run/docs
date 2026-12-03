---
title: Release resources from AMX Mod X modules
description: Prevent leaks in JSON parsing, HTTP requests, sockets, and other module APIs by following the owner's cleanup rules.
---

Use this guide when a Pawn plugin creates objects or opens connections through a module. Start by identifying what each call returns: a resource your code owns, a handle that is only valid during a callback, or an ordinary value. The [resource ownership overview](../../concepts/amxx-resource-ownership/) explains why the AMX Mod X core's cleanup isn't a guarantee for every module.

## JSON: free both the document and a child handle

A successful [`json_parse`](../../reference/amxx/json/json_parse/) creates a document you own. [`json_object_get_value`](../../reference/amxx/json/json_object_get_value/) gives you a new handle pointing at a value already inside it. You must still call [`json_free`](../../reference/amxx/json/json_free/) on that handle, but freeing the wrapper does not remove its value from the document. Release the child handle before the root. If you need the child to outlive the parent, make and later free a [`json_deep_copy`](../../reference/amxx/json/json_deep_copy/).

This example uses the **stock** AMX Mod X JSON module. Save as `json_resource_demo.sma`, then [compile and load it](../../tutorials/amxx-first-plugin/) on a private test server with the JSON module available. Run `amxx_resource_json_demo` in the server console. Expect **[json demo] limit = 3**.

~~~pawn
#include <amxmodx>
#include <json>

public stock const PluginName[] = "JSON ownership demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds.run/";
public stock const PluginDescription[] = "Reads a JSON child and releases both handles.";

public plugin_init()
{
    register_srvcmd("amxx_resource_json_demo", "json_demo");
}

public json_demo()
{
    new JSON:root = json_parse("{^"options^":{^"limit^":3}}");
    if (root == Invalid_JSON)
    {
        server_print("[json demo] Could not parse the document.");
        return PLUGIN_HANDLED;
    }

    new JSON:options = json_object_get_value(root, "options");
    if (options == Invalid_JSON)
    {
        json_free(root);
        server_print("[json demo] Missing options.");
        return PLUGIN_HANDLED;
    }

    new limit = json_object_get_number(options, "limit");
    json_free(options);
    json_free(root);

    server_print("[json demo] limit = %d", limit);
    return PLUGIN_HANDLED;
}
~~~

[`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) calls [`register_srvcmd`](../../reference/amxx/amxmodx/register_srvcmd/) to register the command; [`server_print`](../../reference/amxx/amxmodx/server_print/) shows its output and [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) finishes it. The fixed fixture has a known shape. When parsing external data, use [`json_object_has_value`](../../reference/amxx/json/json_object_has_value/) and validate types before reading. [`json_object_get_number`](../../reference/amxx/json/json_object_get_number/) returns a value, not another handle. A failed parse returns [`Invalid_JSON`](../../reference/amxx/json/JSON/#invalid_json) and needs no release. A valid root with a missing child still needs to be freed.

The [upstream JSON test suite](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/testsuite/json_test.sma#L345-L403) frees temporary wrapper handles as it traverses a document. When removing or replacing a child, release any wrapper that references the old value before that change.

## Easy HTTP: options, request, and response JSON are three lifetimes

- **Options:** In Easy HTTP 1.5.0, [`ezhttp_create_options`](../../reference/amxxeasyhttp/easy_http/ezhttp_create_options/) can arrange automatic release for dispatched requests. That doesn't clean up options you make but never dispatch. An explicit alternative is to pass `false` and call [`ezhttp_destroy_options`](../../reference/amxxeasyhttp/easy_http/ezhttp_destroy_options/) yourself after dispatch or on failure. In this version the request copies the options; see the [REST POST example](../amxx-easy-http-post-to-player/).
- **Request:** The module owns the request handle. Read the status and response in its completion callback, then keep only the data you copied. [`ezhttp_cancel_request`](../../reference/amxxeasyhttp/easy_http/ezhttp_cancel_request/) asks for cancellation; it does not turn the request ID into a resource to free yourself. Do not depend on a Pawn completion callback running during map teardown.
- **Parsed JSON:** Each successful [`ezhttp_parse_json_response`](../../reference/amxxeasyhttp/easy_http/ezhttp_parse_json_response/) creates a separate JSON handle. Release it with [`ezjson_free`](../../reference/amxxeasyhttp/easy_http_json/ezjson_free/) even if the body is valid JSON but doesn't contain the data you expected. It is not a stock JSON handle; do not pass it to the stock module's free function.

:::note[Advanced: open connections are not automatically a leak]
The [Easy HTTP session cache](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/easy_http/session_cache/CprSessionCache.cpp#L54-L119) can keep reusable connections after a request. Unbounded pending work is another problem: add a timeout and limit requests in flight, then check whether the number of live, owned resources comes back toward its usual baseline once the work finishes.
:::

## Sockets: release each descriptor you actually own

When [`socket_open`](../../reference/amxx/sockets/socket_open/) succeeds, the caller owns the descriptor. Hold it under one owner and use [`socket_close`](../../reference/amxx/sockets/socket_close/) on each terminal path for that **owned** connection: completion, timeout, cancellation, or shutdown. Cancel pending polls before releasing the socket and invalidate the saved descriptor. A reused descriptor can point to an unrelated connection; never close an old copy twice.

For the stock blocking API on the pinned build, check both the returned descriptor and the error out-parameter before storing it. The [legacy blocking failure path](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/sockets/sockets.cpp#L121-L171) can return a descriptor number for a connection it already closed. Do not try to close it again. Nonblocking connect has a different in-progress contract. [`socket_recv`](../../reference/amxx/sockets/socket_recv/) can also block the server; a stalled game thread is not itself a descriptor leak.

## Other places to check

| Resource | Typical mistake | What to do |
| --- | --- | --- |
| SQLx tuple, direct connection, or prepared query | An error path returns after only some of the resources were created. | Pair [`SQL_MakeDbTuple`](../../reference/amxx/sqlx/SQL_MakeDbTuple/), [`SQL_Connect`](../../reference/amxx/sqlx/SQL_Connect/), and [`SQL_PrepareQuery`](../../reference/amxx/sqlx/SQL_PrepareQuery/) with [`SQL_FreeHandle`](../../reference/amxx/sqlx/SQL_FreeHandle/) for the objects you own. Free the query before its connection. |
| Threaded SQLx result | Treating a callback-supplied query handle like a handle the plugin created. | The [`SQL_ThreadQuery`](../../reference/amxx/sqlx/SQL_ThreadQuery/) contract says **not** to free the callback's query handle. Read the relevant data during the callback; don't keep the handle. |
| nVault | Opening a new vault per save or load and returning on a missing entry. | Pair a successful [`nvault_open`](../../reference/amxx/nvault/nvault_open/) with [`nvault_close`](../../reference/amxx/nvault/nvault_close/) when that owner is finished. |
| Fakemeta trace result | Allocating a trace per check and forgetting it on the miss path. | Pair every [`create_tr2`](../../reference/amxx/fakemeta/create_tr2/) with [`free_tr2`](../../reference/amxx/fakemeta/free_tr2/). Copy the fields you need before releasing it. |
| Trie iterator or snapshot | Releasing only the trie, or keeping temporary iterator handles forever. | Read their validity rules, and pair the actual iterator and snapshot you create with [`TrieIterDestroy`](../../reference/amxx/celltrie/TrieIterDestroy/) and [`TrieSnapshotDestroy`](../../reference/amxx/celltrie/TrieSnapshotDestroy/) respectively. |
| Data pack | Allocating a pack for later work, then cancelling the work without a cleanup path. | Pair [`CreateDataPack`](../../reference/amxx/datapack/CreateDataPack/) with [`DestroyDataPack`](../../reference/amxx/datapack/DestroyDataPack/) for standalone packs you own. A scheduler does not automatically take ownership of an arbitrary handle you put in callback data. |

When auditing a third-party module, check the exact version's documentation and source if available. Track counts on a disposable test server over a few normal cycles: success, error, and cancellation. Find the path that doesn't release its resource; don't prove the leak by exhausting resources on a live server.
