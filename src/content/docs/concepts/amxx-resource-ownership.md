---
title: Resource ownership and handle lifetimes
description: Why holding a handle is not the same as owning a live AMX Mod X resource.
---

A handle is a value the runtime uses to find an object, such as a menu or a dynamic array. Ownership is a separate question: which part of the plugin decides when the object is no longer needed? Copying the handle does not allocate another object or transfer the responsibility for releasing it.

## A handle is not a permanent identity

[`menu_create`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_create/) allocates a menu. [`menu_display`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_display/) makes it active for a client, a relationship that may end while the allocation still exists. [`menu_destroy`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_destroy/) releases that allocation. The [pinned allocator](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L710-L723) can recycle its number, so an old copy can refer to an entirely different menu.

[`ArrayDestroy`](../../reference/amxx/1.10.0.5490/plugins/include/cellarray.inc/ArrayDestroy/) resets the variable passed by reference; [`menu_destroy`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_destroy/) takes its argument by value. Neither operation clears other copies held elsewhere. A variable that still contains a number does not prove that the original resource exists.

## Lifetimes follow purpose

A static menu can outlive a display and serve multiple clients. A dynamic menu built for one interaction can retire when that interaction ends. Destroying a shared menu when one player exits can affect other viewers; treating every dynamic menu as shared can leak allocations.

In the [pinned destroy implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L1219-L1243), closing a display can [invoke the handler immediately](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L330-L347). That is why the plugin must clear its ownership before release starts, not after it returns. For a one-interaction example, see [Close and free a dynamic menu](../../guides/amxx-menu-handle-lifetime/).
