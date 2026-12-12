---
title: Exchange a round count over a UDP socket
description: Own one nonblocking socket, poll for a loopback echo without waiting in a frame, and close it on every exit.
---

[Course](../amxx-scripting-course/) · Previous: [Check the round counter over HTTP](../amxx-course-rounds-http/).

AMX Mod X 1.10.0.5490's [Sockets module](../../reference/amxx/sockets/) gives you a different level of control. Instead of asking Easy HTTP to manage transport, this version sends one short UDP datagram to **127.0.0.1** and checks one reply. There is no HTTP status or body format here. UDP is a lesson in messages, deadlines, and ownership, not a replacement for HTTP.

```mermaid
stateDiagram-v2
    accTitle: The UDP sample stops after a reply or its deadline
    accDescr: Send one local datagram, then poll for readiness with zero wait. Check a readable reply or report a deadline and close the socket. Polling does not retry the send.
    state "Waiting for reply" as Waiting
    state "Check reply size and value" as Reply
    state "Report timeout" as Timeout
    [*] --> Waiting: send one datagram
    Waiting --> Waiting: no data, poll on a later tick
    Waiting --> Reply: readable
    Waiting --> Timeout: deadline
    Reply --> [*]: cancel task and close
    Timeout --> [*]: cancel task and close
```

## Run an echo fixture on the same host

Save as `rounds_udp_fixture.py` and run `python3 rounds_udp_fixture.py`. Use the same network namespace as the private game server.

~~~python title="rounds_udp_fixture.py"
import socket

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
    sock.bind(("127.0.0.1", 8081))
    while True:
        payload, peer = sock.recvfrom(64)
        if 1 <= len(payload) <= 4 and payload.isdigit():
            sock.sendto(payload, peer)
~~~

~~~pawn playground title="course_rounds_udp.sma"
#include <amxmodx>
#include <amxmisc>
#include <sockets>

public stock const PluginName[] = "Course round counter: UDP";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-course-rounds-udp/";
public stock const PluginDescription[] = "Exchanges the round count with a local service in a UDP datagram.";

const POLL = 4300;
new g_rounds;
new g_socket = -1;
new Float:g_deadline;
new g_expected[16];

public plugin_init()
{
    register_srvcmd("course_rounds", "SendRounds");
    register_logevent("RoundStarted", 2, "0=World triggered", "1=Round_Start");
}

public RoundStarted()
{
    if (g_rounds < 9999)
        g_rounds++;
}

public SendRounds()
{
    if (g_socket != -1)
        return PLUGIN_HANDLED;

    new error;
    g_socket = socket_open("127.0.0.1", 8081, SOCKET_UDP, error, SOCK_NON_BLOCKING);
    if (g_socket == -1)
    {
        server_print("[course] Could not open UDP socket (%d).", error);
        return PLUGIN_HANDLED;
    }
    new length = formatex(g_expected, charsmax(g_expected), "%d", g_rounds);
    if (socket_send2(g_socket, g_expected, length) != length)
    {
        server_print("[course] Could not send UDP datagram.");
        CloseSocket();
        return PLUGIN_HANDLED;
    }
    g_deadline = get_gametime() + 2.0;
    set_task_ex(0.1, "PollReply", .id = POLL, .flags = SetTask_Repeat);
    return PLUGIN_HANDLED;
}

public PollReply()
{
    if (get_gametime() >= g_deadline)
    {
        server_print("[course] UDP reply timed out.");
        CloseSocket();
        return;
    }
    if (!socket_is_readable(g_socket, 0))
        return;

    new reply[16];
    new size = socket_recv(g_socket, reply, sizeof(reply));
    new expectedLength = strlen(g_expected);
    new bool:matches = size == expectedLength;
    for (new i = 0; matches && i < expectedLength; i++)
    {
        if (reply[i] != g_expected[i])
            matches = false;
    }
    if (matches)
        server_print("[course] UDP echoed: %s", g_expected);
    else
        server_print("[course] Unexpected UDP reply.");
    CloseSocket();
}

public plugin_end()
{
    CloseSocket();
}

stock CloseSocket()
{
    remove_task(POLL);
    if (g_socket != -1)
    {
        socket_close(g_socket);
        g_socket = -1;
    }
}
~~~

[Open the socket](../../reference/amxx/sockets/socket_open/) with `SOCK_NON_BLOCKING` and a numeric loopback address. [`socket_send2`](../../reference/amxx/sockets/socket_send2/) sends the exact byte count; it does not depend on a terminator. [`socket_is_readable`](../../reference/amxx/sockets/socket_is_readable/) with timeout `0` probes immediately. The next check is scheduled using [`set_task_ex`](../../reference/amxx/amxmisc/set_task_ex/). Compare the received length before inspecting the data; this known reply is at most four bytes. A send alone never confirms receipt. Every completed, failed, or abandoned attempt releases its task and socket.

Replace the HTTP plugin with this one. Run `course_rounds` once before a round, then again after a normal round; expect `UDP echoed: 0` and a positive count. Stop the fixture and try again: expect a timeout or a receive failure, depending on how the operating system reports the closed local port. Run again after restarting the fixture to check that no stale socket is left.

**Common mistake:** A timer callback still runs on the game thread. Do not make a blocking receive safe by just moving it inside a timer. This exercise permits one loopback request at a time, never retries automatically, and is not a public networking service.

The database chapter returns to the **persistence** problem from the file stage. It does not require the HTTP or UDP fixture. For a more advanced use of UDP after this exercise, see [HLTV AutoRecord](https://forums.alliedmods.net/printthread.php?t=109583).

Next: [Store the round counter in SQLite](../../guides/amxx-sqlite-round-counter-crud/).

For a real plugin using the same lifecycle ideas, see [how HLTV AutoRecord handles replies](../../concepts/amxx-hltv-autorecord/).
