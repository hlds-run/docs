---
title: Check the round counter over HTTP
description: Send a bounded asynchronous GET to a local test fixture and distinguish transfer failures from HTTP status.
---

[Course](../amxx-scripting-course/) · Previous: [Save a round counter to a file](../amxx-course-rounds-file/).

This version still counts normal CS 1.6 round starts, but does not write the file. The console command sends a **snapshot** of the current number to a local HTTP fixture. The fixture echoes the number; this GET does not change remote state, record a score, or send player information. Use AMX Mod X 1.10.0.5490 and [AmxxEasyHttp 1.5.0](../../guides/amxx-check-http-response/) with its module and `easy_http.inc`.

```mermaid
sequenceDiagram
    participant Game as Game thread
    participant HTTP as Easy HTTP
    participant Fixture as Local fixture
    Game->>HTTP: Queue GET for the current count
    Game-->>Game: Continue the game
    HTTP->>Fixture: Request the count echo
    Fixture-->>HTTP: Status and body
    HTTP-->>Game: Invoke the completion callback
```

If you use the **Open in Playground** button, **AmxxEasyHttp** is already selected in the API include library. Running the code still needs the actual server module and local fixture.

## Run the loopback fixture

Save this as `rounds_http_fixture.py`. Run `python3 rounds_http_fixture.py` in the same network namespace as your private game server. This is a local teaching fixture, not a production web service.

~~~python title="rounds_http_fixture.py"
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit


class RoundEcho(BaseHTTPRequestHandler):
    def do_GET(self):
        target = urlsplit(self.path)
        values = parse_qs(target.query).get("count", [])
        if target.path != "/rounds" or len(values) != 1:
            self.send_error(404)
            return
        count = values[0]
        if not (1 <= len(count) <= 4 and count.isascii() and count.isdecimal()):
            self.send_error(400)
            return
        body = f"rounds={count}".encode("ascii")
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=ascii")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


HTTPServer(("127.0.0.1", 8080), RoundEcho).serve_forever()
~~~

~~~pawn playground title="course_rounds_http.sma" include-packages="amxxeasyhttp@1.5.0"
#include <amxmodx>
#include <easy_http>

public stock const PluginName[] = "Course round counter: HTTP";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-course-rounds-http/";
public stock const PluginDescription[] = "Sends the round count to a local HTTP service and checks its response.";

new g_rounds;
new bool:g_pending;

public plugin_init()
{
    register_srvcmd("course_rounds", "CheckRounds");
    register_logevent("RoundStarted", 2, "0=World triggered", "1=Round_Start");
}

public RoundStarted()
{
    if (g_rounds < 9999)
        g_rounds++;
}

public CheckRounds()
{
    if (g_pending)
        return PLUGIN_HANDLED;

    new url[96];
    formatex(url, charsmax(url), "http://127.0.0.1:8080/rounds?count=%d", g_rounds);
    new EzHttpOptions:options = ezhttp_create_options(false);
    ezhttp_option_set_timeout(options, 3000);
    new EzHttpRequest:request = ezhttp_get(url, "RoundsReply", options);
    ezhttp_destroy_options(options);

    g_pending = request != EzHttpRequest:0;
    if (!g_pending)
        server_print("[course] Could not start HTTP request.");
    return PLUGIN_HANDLED;
}

public RoundsReply(EzHttpRequest:request)
{
    g_pending = false;
    if (ezhttp_get_error_code(request) != EZH_OK)
    {
        server_print("[course] HTTP transport failed.");
        return;
    }

    new status = ezhttp_get_http_code(request);
    if (status != 200)
    {
        server_print("[course] Unexpected HTTP status: %d.", status);
        return;
    }

    new body[64];
    ezhttp_get_data(request, body, charsmax(body));
    server_print("[course] HTTP 200: %s", body);
}
~~~

Replace the file version with this one. Run `course_rounds` and expect `[course] HTTP 200: rounds=0` before any round starts. Start one round and try again. Stop the fixture and repeat: the callback should report a transport failure, without freezing play. Do not put player-supplied URLs or secrets into this request.

**Common mistake:** A nonzero request handle means dispatch started, not that the server returned 200. Compare the three layers in the [full HTTP response guide](../../guides/amxx-check-http-response/): transport, status, and payload.

Next: [Exchange the count over a UDP socket](../amxx-course-rounds-udp/).
