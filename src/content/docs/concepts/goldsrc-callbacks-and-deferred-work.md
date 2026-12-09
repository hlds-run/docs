---
title: GoldSrc callbacks and deferred work
description: Why blocking a callback delays the server, and what asynchronous work changes.
---

GoldSrc does server work in frames. The engine's [Game DLL callback table](../../reference/hlsdk/eiface/#type-dll_functions) includes a frame callback, and [AMX Mod X runs its task manager in the hook after that callback](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L1351-L1360). The next frame cannot progress until the current callback returns.

Waiting is therefore a shared cost. An HTTP request might return quickly in testing but wait on DNS or a slow service during a match. If the callback waits synchronously, that delay affects players who did not ask for anything. Heavy computation can cause the same stall.

## Later is not elsewhere

[`set_task`](../../reference/amxx/amxmodx/set_task/) schedules a callback for a later frame; it does not move it to a worker thread. In contrast, [`ezhttp_get`](../../reference/amxxeasyhttp/easy_http/ezhttp_get/) lets the network request wait off the game thread. The Pawn completion callback still runs during a server frame.

~~~mermaid
flowchart TD
    accTitle: Deferred timers and asynchronous HTTP
    A["Pawn callback starts work"] --> B["Timer: wait for a later frame"]
    A --> C["HTTP: wait off the game thread"]
    B --> D["Pawn callback runs on the game thread"]
    C --> D
~~~

:::note[Advanced: follow the request through the extension]
The extension queues the I/O in a [worker queue](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/easy_http/EasyHttp.cpp#L196-L216), then [invokes the completion callback](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/easy_http/EasyHttp.cpp#L280-L304) from a [server frame](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/module.cpp#L1260-L1267). You don’t need to read these C++ files to use the callback.
:::

## Public callbacks and at-sign names

When AMX Mod X must find a function by name, export it as a **public** function. The usual spelling in these lessons is `public ShowReady()`. In some plugins you may instead see `@ShowReady()`, without the `public` keyword. Pawn treats that spelling as public too, and the `@` stays part of the name. There is no separate API for it: pass the exact name to the same registration function, such as [`set_task`](../../reference/amxx/amxmodx/set_task/).

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "Public callback names demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/goldsrc-callbacks-and-deferred-work/";
public stock const PluginDescription[] = "Schedule two public callbacks with distinct exported names.";

public plugin_init()
{
    set_task(1.0, "ShowReady");
    set_task(2.0, "@ShowReady");
}

public ShowReady()
{
    server_print("Named public");
}

@ShowReady()
{
    server_print("At-prefixed public");
}
~~~

Here you get two different public exports, not two aliases for the same function. [`server_print`](../../reference/amxx/amxmodx/server_print/) shows which callback ran. A direct Pawn call uses the actual name too, for example `@ShowReady()`. Exporting a function does not schedule it on its own. Built-in forwards are looked up under fixed names, so keep [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) as written: `@plugin_init` is a different name AMX Mod X will not recognize as that forward. See [the Pawn language guide, “Public functions”](https://raw.githubusercontent.com/compuphase/pawn/66e67291326b193045e52e4d6bcb51663260d6c3/doc/pawn-lang.pdf#page=87).

## Independence changes failure behavior

Asynchronous work lets a service outage affect the feature instead of the game loop. It does not remove failure: queues can grow, a large result can stall the completion handler, and results can arrive after a connection or map ends. Deadlines, queue limits, and checking whether a result still applies protect different boundaries. See [Check an HTTP health endpoint](../../guides/amxx-check-http-response/) for a practical example.
