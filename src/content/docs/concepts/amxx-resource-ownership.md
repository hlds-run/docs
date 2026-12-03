---
title: Resource ownership and handle lifetimes
description: Why holding a handle is not the same as owning a live AMX Mod X resource.
---

A handle is a value the runtime uses to find an object, such as a menu or a dynamic array. Ownership is a separate question: which part of the plugin decides when the object is no longer needed? Copying the handle does not allocate another object or transfer the responsibility for releasing it.

## A handle is not a permanent identity

[`menu_create`](../../reference/amxx/newmenus/menu_create/) allocates a menu. [`menu_display`](../../reference/amxx/newmenus/menu_display/) makes it active for a client, a relationship that may end while the allocation still exists. [`menu_destroy`](../../reference/amxx/newmenus/menu_destroy/) releases that allocation. The [pinned allocator](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L710-L723) can recycle its number, so an old copy can refer to an entirely different menu.

[`ArrayDestroy`](../../reference/amxx/cellarray/ArrayDestroy/) resets the variable passed by reference; [`menu_destroy`](../../reference/amxx/newmenus/menu_destroy/) takes its argument by value. Neither operation clears other copies held elsewhere. A variable that still contains a number does not prove that the original resource exists.

~~~mermaid
flowchart TD
    accTitle: Keep, transfer, or borrow a handle
    A{"What did the API hand you?"}
    A -->|Owned| B["Close it when finished"]
    A -->|Borrowed| C["Use it only while valid"]
    A -->|Ownership transferred| D["Let the documented new owner close it"]
~~~

## Lifetimes follow purpose

A static menu can outlive a display and serve multiple clients. A dynamic menu built for one interaction can retire when that interaction ends. Destroying a shared menu when one player exits can affect other viewers; treating every dynamic menu as shared can leak allocations.

In the [pinned destroy implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L1219-L1243), closing a display can [invoke the handler immediately](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L330-L347). That is why the plugin must clear its ownership before release starts, not after it returns. For a one-interaction example, see [Close and free a dynamic menu](../../guides/amxx-menu-handle-lifetime/).

## What map cleanup does and does not free

| Resource | Release when the owner is done | Cleanup boundary |
| --- | --- | --- |
| File stream from [`fopen`](../../reference/amxx/file/fopen/) | [`fclose`](../../reference/amxx/file/fclose/) once after every successful open. | Don't rely on a dropped Pawn variable or a map change. The default file backend owns an underlying C stream; leaked streams can exhaust the server process's file descriptors. See [the file guide](../../guides/amxx-close-file-handles/). |
| Array from [`ArrayCreate`](../../reference/amxx/cellarray/ArrayCreate/) or trie from [`TrieCreate`](../../reference/amxx/celltrie/TrieCreate/) | [`ArrayDestroy`](../../reference/amxx/cellarray/ArrayDestroy/) or [`TrieDestroy`](../../reference/amxx/celltrie/TrieDestroy/) when finished. | AMX Mod X 1.10 clears the shared registries on map deactivation. It cannot know when your plugin has finished using an object during the map. |
| Menu from [`menu_create`](../../reference/amxx/newmenus/menu_create/) | [`menu_destroy`](../../reference/amxx/newmenus/menu_destroy/) once, after its last intended use. | The pinned build clears menu allocations on map deactivation. Exit and display replacement change the visible menu, not ownership of its resource. |

Use [`plugin_end`](../../reference/amxx/amxmodx/plugin_end/) for resources meant to live for the whole plugin. Release a temporary resource earlier, on the last path that uses it. In 1.10, the map-wide sweep runs **after** the plugin-end forward; it isn't a per-plugin garbage collector or a replacement for a clearly defined owner.

:::note[Advanced: when the array fallback appeared]
[AMX Mod X 1.8.0](https://wiki.alliedmods.net/AMX_Mod_X_1.8.0_Changes) introduced dynamic arrays. Its [source already deletes surviving arrays at the next map's initialization](https://github.com/alliedmodders/amxmodx/blob/amxmodx-1.8.0/amxmodx/meta_api.cpp#L409-L413). [1.9.0.5303](https://github.com/alliedmodders/amxmodx/blob/1.9.0.5303/amxmodx/meta_api.cpp#L419-L430) still cleared the registry there. In the 1.10 series, [upstream PR #912](https://github.com/alliedmodders/amxmodx/pull/912), listed as build 5412 in the [build history](https://www.amxmodx.org/downloads-new.php?all=1&branch=master), added cleanup on map deactivation and Metamod detach. The [pinned 1.10 implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L758-L802) shows the order explicitly.
:::

## Why the VM cannot clean up every resource

Pawn sees a handle as a value. The runtime doesn't know that overwriting it is meant to close an OS descriptor, free a JSON object, or cancel native work. A module can track some of its own handles and clean them up at teardown; that is a safety net, not a way to infer the last time a Pawn plugin used a resource. Native extensions can also have leaks or cleanup bugs of their own. A leak may be a missing release in the plugin, a bad ownership contract at the boundary, or a bug in the module; determine which before assigning the cause.

For example, the stock JSON module is [configured to reload on map change](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/json/moduleconfig.h#L21-L29). That helps at map teardown but doesn't prevent a loop from accumulating JSON handles during a map. Other modules have different rules: Easy HTTP owns request handles, the plugin owns separately parsed response JSON, and a successful socket open gives the plugin an OS descriptor it must close. A database's threaded-query callback can instead hand you a borrowed query handle that you **must not** free.

:::caution[Name the owner before you store a handle]
Check the exact API version for the success sentinel, the matching release call, and whether a callback lends or transfers ownership. Close on error and cancellation paths as well as success. Clear your copy after release and do not keep aliases. Use plugin shutdown as a backup for plugin-lifetime resources, not as the only cleanup for work that ends earlier.
:::

See [Release resources from AMX Mod X modules](../../guides/amxx-module-resource-cleanup/) for JSON, HTTP, sockets, SQLx, vaults, and several other concrete cases.
