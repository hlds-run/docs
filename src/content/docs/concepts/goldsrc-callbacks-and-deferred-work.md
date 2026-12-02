---
title: GoldSrc callbacks and deferred work
description: Why blocking a callback delays the server, and what asynchronous work changes.
---

GoldSrc does server work in frames. The engine's [Game DLL callback table](../../reference/hlsdk/2024-10-02/engine/eiface.h/#type-dll_functions) includes a frame callback, and [AMX Mod X runs its task manager in the hook after that callback](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L1351-L1360). The next frame cannot progress until the current callback returns.

Waiting is therefore a shared cost. An HTTP request might return quickly in testing but wait on DNS or a slow service during a match. If the callback waits synchronously, that delay affects players who did not ask for anything. Heavy computation can cause the same stall.

## Later is not elsewhere

[`set_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/set_task/) schedules a callback for a later frame; it does not move it to a worker thread. In contrast, [`ezhttp_get`](../../reference/amxxeasyhttp/1.5.0/amxx/scripting/include/easy_http.inc/ezhttp_get/) puts the request on an extension [worker queue](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/easy_http/EasyHttp.cpp#L196-L216), then [invokes the completion callback](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/easy_http/EasyHttp.cpp#L280-L304) during a [server frame](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/module.cpp#L1260-L1267). The network wait is off the frame path; the Pawn completion handler is not.

## Independence changes failure behavior

Asynchronous work lets a service outage affect the feature instead of the game loop. It does not remove failure: queues can grow, a large result can stall the completion handler, and results can arrive after a connection or map ends. Deadlines, queue limits, and checking whether a result still applies protect different boundaries. See [Check an HTTP health endpoint](../../guides/amxx-check-http-response/) for a practical example.
