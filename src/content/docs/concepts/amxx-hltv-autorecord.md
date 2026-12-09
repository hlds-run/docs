---
title: How AMX Mod X plugins control HLTV recording
description: Follow HLTV AutoRecord from a player threshold to a demo file, and learn to tell a proxy RCON reply from a different GoldSrc challenge.
---

[HLTV AutoRecord 1.7 by Dr.Aft](https://forums.alliedmods.net/printthread.php?t=109583) starts recording when enough players are on a GoldSrc server and stops when the count falls below that threshold. The interesting part is not counting players. It's deciding whether a separate process has actually started recording when all you have sent it is a UDP datagram.

This is a case study of the [historical Pawn implementation](https://forums.alliedmods.net/archive/index.php/t-109583.html), not an installation recommendation. Use the recording controls only with an HLTV proxy you administer, on a private management network.

## Follow two separate connections

HLTV is a client of the game server **and** a service with its own administrative console. It joins the game to receive frames. The AMX Mod X plugin runs inside the game server and sends recording commands to the **HLTV proxy**, not back to HLDS. The proxy creates the demo in its own mod directory. A plugin that sees an HLTV client slot can still have an unreachable or different administration endpoint.

~~~mermaid
sequenceDiagram
    participant Game as HLDS or ReHLDS
    participant Plugin as AMX Mod X plugin
    participant Proxy as HLTV proxy
    Proxy->>Game: Joins as a spectator client
    Game->>Plugin: Player count crosses threshold
    Plugin->>Proxy: Requests an administrative challenge over UDP
    Proxy-->>Plugin: Returns the RCON challenge
    Plugin->>Proxy: Sends the authorized recording command
    Note over Plugin,Proxy: Sent does not mean recording
    Proxy->>Proxy: Writes a demo from its delayed game stream
~~~

The [HLTV proxy manual](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/HLTV/README.md#recording-hltv-demos) describes `record`, `stoprecording`, and `status`, and explains where the demo is written. The spectator delay affects **which game frames** reach the recording, not **when a socket is ready**.

## What AutoRecord did, and what to keep

| Concern | In the original plugin | In a new implementation |
| --- | --- | --- |
| Identify a proxy | Takes the first connected HLTV client and remembers its peer address. | Use [`is_user_hltv`](../../reference/amxx/amxmodx/is_user_hltv/) for game-side presence and an operator-configured address for administration. Confirm the selected proxy is following the expected server. |
| Decide when to record | Player callbacks update the count. Crossing the configured threshold schedules a start or stop. | Separate desired state (threshold and map policy) from observed proxy state. Recheck the threshold when a delayed start is due. |
| Wait for the reply | A timer checks the socket, and another timer clears the cached challenge. | Keep one in-flight request and one socket owner. Poll without waiting inside the frame. Use a request deadline and discard stale replies after a proxy change or map change. |
| Handle the broadcast buffer | Uses the configured HLTV delay to schedule the start later. | Make the recording window explicit and check it in the resulting demo. A network retry delay must not double as the broadcast delay. |
| Decide whether it worked | Changes the local flag when sending the command. | Distinguish `sent`, `confirmed`, and `unknown`. Check the proxy's recording status or output file before declaring success. |

## Three replies can all be called a challenge

The key to the ReHLDS and ReUnion compatibility question is **which process receives which request**. The word “challenge” alone does not identify a protocol.

| Exchange | Applies to | What the pinned source shows |
| --- | --- | --- |
| Administrative RCON challenge | The configured HLTV proxy, for recording control | [ReHLTV's `ReplyServiceChallenge`](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/HLTV/Proxy/src/Proxy.cpp#L1368-L1372) emits the ASCII body `challenge rcon <unsigned-decimal>` followed by a newline for an RCON request. The [sender](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/HLTV/Core/src/NetSocket.cpp#L374-L386) adds the connectionless header and sends a final NUL byte. |
| Client connection challenge | The game server's `getchallenge` flow | [ReHLDS `SVC_GetChallenge`](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/engine/sv_main.cpp#L2661-L2683) builds a different reply with connection and authentication fields. The adjacent [`SVC_ServiceChallenge`](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/engine/sv_main.cpp#L2685-L2706) is the game server's separate RCON path, not the proxy implementation. Even an identical-looking RCON reply from HLDS is not a reply from HLTV. |
| Server-browser query challenge | The game server's query endpoint with ReUnion | In the inspected ReUnion revision, [the query writer](https://github.com/rehlds/ReUnion/blob/df6ccc9747b0bf98225856380776371d559c1d93/reunion/src/server_info.cpp#L216-L226) emits a binary `S2C_CHALLENGE` and a 32-bit value. [The player-list query handler](https://github.com/rehlds/ReUnion/blob/df6ccc9747b0bf98225856380776371d559c1d93/reunion/src/server_info.cpp#L400-L415) calls it. This is not a second RCON response format to accept. |

AutoRecord's receive path copies from a fixed position in the reply buffer. That happens to point at the decimal field in the expected historical packet, but it does not prove that the correct header, verb, service, and complete field were present. Repair the parser by checking the received length and envelope first, then requiring the expected tokens, rather than moving the numeric offset. Match the response to the configured endpoint and the current operation **before** it advances your recording state.

A mixed installation can make it look like ReUnion changed the proxy reply. The pinned ReUnion source instead installs [a packet hook on the game server](https://github.com/rehlds/ReUnion/blob/df6ccc9747b0bf98225856380776371d559c1d93/reunion/src/server_info.cpp#L718-L731). It can change what you see at that endpoint. That is a reason to check the destination, not evidence that every ReUnion release alters replies inside the separate ReHLTV process. Accept a different proxy format only if a redacted fixture and the source of the **installed proxy build** establish it.

### The historical ReHLTV report is a different clue

In [ReHLDS issues #471](https://github.com/rehlds/ReHLDS/issues/471) and [#476](https://github.com/rehlds/ReHLDS/issues/476), one operator reported that recording worked with the original proxy library, failed on ReHLTV 3.0.0.567-dev, and worked again on 3.0.0.570-dev. The report shows a successful announcement and a rejected recording attempt from different source UDP ports, not a byte-for-byte comparison of replies.

In the inspected ReHLTV revision, [challenge lookup and validation](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/HLTV/Proxy/src/Proxy.cpp#L1312-L1365) compare the base address and check the challenge's age. The [command handler](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/HLTV/Proxy/src/Proxy.cpp#L1568-L1590) distinguishes an invalid challenge from a bad password. Keeping one socket until an operation finishes removes avoidable port changes and gives the plugin one place to close the descriptor. It is not a substitute for checking the actual proxy versions.

## Treat the socket as state, not as a wait

A task callback still runs on the game thread. The default socket readiness timeout is **100,000 microseconds (100 ms)**; scheduling the callback does not remove that wait. Open a [nonblocking socket](../../reference/amxx/sockets/socket_open/) using the configured numeric address, then poll with [`socket_is_readable(socket, 0)`](../../reference/amxx/sockets/socket_is_readable/). Schedule bounded checks with [`set_task_ex`](../../reference/amxx/amxmisc/set_task_ex/) from `<amxmisc>`. Use an operation deadline independent of the next timer tick. Check [`socket_recv`](../../reference/amxx/sockets/socket_recv/)'s return before inspecting the buffer, and [close the socket](../../reference/amxx/sockets/socket_close/) on success, expiry, cancellation and unload.

| State | Advance only when |
| --- | --- |
| Idle | A threshold crossing changes the desired state and the configured proxy is eligible. |
| Awaiting challenge | A complete, matching reply arrives before the deadline. No response means a later poll, not a loop that blocks the game. |
| Awaiting confirmation | A documented proxy result, or a status check, confirms the desired state. On timeout, mark it unknown rather than blindly resending a potentially applied command. |
| Complete or cancelled | The scheduled poll is removed and the descriptor is closed once. In-flight work for an old map or proxy cannot update the new state. |

Keep credentials out of examples, logs, screenshots, and packet captures. Log the stage and outcome instead. Never pass arbitrary player text through to the proxy console.

## Check the reply parser without any sockets

This small plugin tests the **ASCII body only**. A transport adapter must first check the datagram's sender, header and actual length. Reject a read filling the entire receive buffer because it may be truncated. Strip at most one final wire NUL, reject embedded NUL bytes within the reported length, then explicitly terminate the body you give to Pawn. A ready socket is not proof of a complete reply.

The parser keeps the decimal as text to avoid interpreting a valid 32-bit unsigned value as a negative Pawn cell. It rejects unexpected tokens rather than guessing which numbers belong to a different protocol.

~~~pawn playground title="hltv_challenge_fixtures.sma"
#include <amxmodx>

public stock const PluginName[] = "HLTV reply fixtures";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-hltv-autorecord/";
public stock const PluginDescription[] = "Classify fixed HLTV challenge and reply fixtures without sending packets.";

public plugin_init()
{

    check_reply("challenge rcon 42^n", "42");
    check_reply("challenge rcon 4294967295^r^n", "4294967295");
    check_reply("challenge rcon 4294967296^n", "");
    check_reply("challenge rcon 42 extra^n", "");
    check_reply("challenge rcon -42^n", "");
    check_reply("challenge rcon ^n", "");
    check_reply("query challenge 42^n", "");
    check_reply("challenge rcon 42^r", "");
}

stock check_reply(const body[], const expected[])
{
    new token[11];
    new bool:accepted = read_rcon_challenge(body, token, sizeof token);
    new bool:passed = expected[0] != 0
        ? (accepted && equal(token, expected))
        : !accepted;

    server_print("[hltv-fixture] %s", passed ? "PASS" : "FAIL");
}

stock bool:read_rcon_challenge(const body[], token[], capacity)
{
    const prefixLength = 15; // Length of "challenge rcon ".
    if (capacity <= 0 || !equal(body, "challenge rcon ", prefixLength))
    {
        return false;
    }

    new length = 0;
    while (body[prefixLength + length] >= '0'
        && body[prefixLength + length] <= '9')
    {
        if (++length > 10)
        {
            return false;
        }
    }

    if (length == 0 || length >= capacity)
    {
        return false;
    }

    new end = prefixLength + length;
    if (body[end] == '^r' && body[end + 1] == '^n')
    {
        end++;
    }
    if (body[end] == '^n')
    {
        end++;
    }
    if (body[end] != 0)
    {
        return false;
    }

    new digits[11];
    copy(digits, length, body[prefixLength]);
    if (length == 10 && strcmp(digits, "4294967295") > 0)
    {
        return false;
    }

    copy(token, capacity - 1, digits);
    return true;
}
~~~

Expected on a private server: eight `PASS` lines in the server console when the plugin loads. These cases are made-up input; passing them proves nothing about reachability or recording.

## Verify the recording separately

| Test on a private installation | Expected evidence |
| --- | --- |
| Start and stop from the proxy console before testing Pawn. | `status` and a playable demo show that the proxy can write to its own mod directory. |
| Cross the threshold once in each direction. | One start and one stop are confirmed. The expected map and segment are present in the demo. |
| Let an operation time out while the proxy is unavailable. | The game continues to run, the operation expires, and no local success is reported. |
| Change map or replace the proxy while a timer is pending. | The old timer and socket are removed, and no late reply changes the new map's state. |
| Compare a working and a failing stack. | Record the exact HLDS/ReHLDS, HLTV/ReHLTV, and ReUnion versions, the responding process, and the reply category. Compare replies without recording credentials. |

For a precursor to this case, start with [deferred callbacks](../goldsrc-callbacks-and-deferred-work/) and [separate task IDs](../../guides/amxx-player-task-ids/). For a different networking layer, see [check an HTTP response](../../guides/amxx-check-http-response/): an HTTP module owns the sockets, but your plugin still owns the request lifetime and the decision about success.
