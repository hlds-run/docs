---
title: Check an HTTP health endpoint from an AMX Mod X plugin
description: Make an asynchronous HTTP request and distinguish a transport failure, HTTP error, or invalid status payload.
---

Use [AMX Mod X 1.10.0.5490](../../reference/amxx/) and [AmxxEasyHttp 1.5.0](../../reference/amxxeasyhttp/) to check a service without holding up the game server. Install the [matching extension release](https://github.com/Next21Team/AmxxEasyHttp/releases/tag/1.5.0) on a test server and use its Pawn includes. See the [first plugin guide](../../tutorials/amxx-first-plugin/) to compile and load the example.

## Send one bounded request

The example uses a fixed local test URL.

:::caution[Keep deployment URLs and secrets under your control]
Use an HTTPS endpoint operated or approved by the server owner. Do not construct it from chat messages or put secrets in source or logs.
:::

~~~pawn
#include <amxmodx>
#include <easy_http>

new const STATUS_URL[] = "http://127.0.0.1:8080/status";
const STATUS_TIMEOUT_MS = 3000;

new bool:g_statusPending;

public stock const PluginName[] = "HTTP status check";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-check-http-response/";
public stock const PluginDescription[] = "Send an asynchronous health check and report its result.";

public plugin_init()
{
    register_srvcmd("amxx_check_service", "CheckService");
}

public CheckService()
{
    if (g_statusPending)
    {
        server_print("[status] A check is already running.");
        return PLUGIN_HANDLED;
    }

    new EzHttpOptions:options = ezhttp_create_options(false);
    ezhttp_option_set_timeout(options, STATUS_TIMEOUT_MS);

    new EzHttpRequest:request = ezhttp_get(STATUS_URL, "OnStatusResponse", options);
    ezhttp_destroy_options(options);

    if (request == EzHttpRequest:0)
    {
        server_print("[status] Could not start the request.");
        return PLUGIN_HANDLED;
    }

    g_statusPending = true;
    return PLUGIN_HANDLED;
}

public OnStatusResponse(EzHttpRequest:request)
{
    g_statusPending = false;

    new EzHttpErrorCode:error = ezhttp_get_error_code(request);
    if (error != EZH_OK)
    {
        server_print("[status] Request failed before a usable response (code %d).", _:error);
        return;
    }

    new status = ezhttp_get_http_code(request);
    if (status != 200)
    {
        server_print("[status] Service returned HTTP %d; expected 200.", status);
        return;
    }

    new EzJSON:response = ezhttp_parse_json_response(request);
    if (response == EzInvalid_JSON)
    {
        server_print("[status] HTTP 200 response is not valid JSON.");
        return;
    }

    if (!ezjson_is_object(response) || !ezjson_object_has_value(response, "ready", EzJSONBoolean))
    {
        ezjson_free(response);
        server_print("[status] HTTP 200 response has no boolean ready field.");
        return;
    }

    new bool:ready = ezjson_object_get_bool(response, "ready");
    ezjson_free(response);

    if (ready)
        server_print("[status] Service is ready.");
    else
        server_print("[status] Service reports that it is not ready.");
}
~~~

1. In [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/), [`register_srvcmd`](../../reference/amxx/amxmodx/register_srvcmd/) installs the server-console command. It uses [`server_print`](../../reference/amxx/amxmodx/server_print/) for feedback and returns [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled).
2. [`ezhttp_create_options`](../../reference/amxxeasyhttp/easy_http/ezhttp_create_options/) gives this plugin explicit ownership when passed false. [`ezhttp_option_set_timeout`](../../reference/amxxeasyhttp/easy_http/ezhttp_option_set_timeout/) takes milliseconds. [`ezhttp_get`](../../reference/amxxeasyhttp/easy_http/ezhttp_get/) queues work and invokes the callback later. A zero handle means dispatch did not start. Version 1.5.0 [snapshots the options](https://github.com/Next21Team/AmxxEasyHttp/blob/06bc647b2a8897280ce87891d114c4111d85e034/src/module.cpp#L976-L978), so [`ezhttp_destroy_options`](../../reference/amxxeasyhttp/easy_http/ezhttp_destroy_options/) can release them immediately.
3. Check transport first with [`ezhttp_get_error_code`](../../reference/amxxeasyhttp/easy_http/ezhttp_get_error_code/), which returns [`EzHttpErrorCode`](../../reference/amxxeasyhttp/easy_http/EzHttpErrorCode/). [`EZH_OK`](../../reference/amxxeasyhttp/easy_http/EzHttpErrorCode/#ezh_ok) means the transfer completed, not that the service was healthy. Use [`ezhttp_get_http_code`](../../reference/amxxeasyhttp/easy_http/ezhttp_get_http_code/) in the callback; only HTTP 200 carries this recipe's health payload.
4. [`ezhttp_parse_json_response`](../../reference/amxxeasyhttp/easy_http/ezhttp_parse_json_response/) returns an [`EzJSON`](../../reference/amxxeasyhttp/easy_http_json/EzJSON/) handle or [`EzInvalid_JSON`](../../reference/amxxeasyhttp/easy_http_json/EzJSON/#ezinvalid_json). Check [`ezjson_is_object`](../../reference/amxxeasyhttp/easy_http_json/macros-helper-macros-for-checking-type-L36/#ezjson_is_object) and [`ezjson_object_has_value`](../../reference/amxxeasyhttp/easy_http_json/ezjson_object_has_value/) with [`EzJSONBoolean`](../../reference/amxxeasyhttp/easy_http_json/EzJSONType/#ezjsonboolean), then read with [`ezjson_object_get_bool`](../../reference/amxxeasyhttp/easy_http_json/ezjson_object_get_bool/). Call [`ezjson_free`](../../reference/amxxeasyhttp/easy_http_json/ezjson_free/) for every successfully allocated response handle.

Read the request in its callback rather than retaining the handle. The example allows one request in flight and never retries automatically. Do not assume a pending callback will finish during a map change.

## Try success and failure locally

Run this fixture on the same host and network namespace as the test server. Save as `status_fixture.py` and run `python3 status_fixture.py ready`. Then run `amxx_check_service` in the game server console; restart the fixture with other modes to try failures.

~~~python
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

mode = sys.argv[1]
status, body, delay = {
    "ready": (200, b'{"ready":true}', 0),
    "not-ready": (200, b'{"ready":false}', 0),
    "bad-json": (200, b'not JSON', 0),
    "bad-shape": (200, b'{"ready":"yes"}', 0),
    "unavailable": (503, b'{}', 0),
    "slow": (200, b'{"ready":true}', 5),
}[mode]

class StatusHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        time.sleep(delay)
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass  # The client may have timed out.

ThreadingHTTPServer(("127.0.0.1", 8080), StatusHandler).serve_forever()
~~~

Expect `ready` and `not-ready` to report different service states. `bad-json` and `bad-shape` must fail explicitly on the payload. `unavailable` must report HTTP 503 rather than a transport failure. `slow` should report a request error around the timeout; a second command while it is pending should not queue another request. Stopping the fixture should also yield a transport error.

[HLDS.run Docs issue #124](https://github.com/hlds-run/docs/issues/124) tracks a practical HTTP-integration recipe. This example uses the pinned extension contracts and a local fixture rather than depending on a live public service.
