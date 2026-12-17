---
title: Check whether Steam can find your ReHLDS server
description: Query a ReHLDS server with A2S_INFO and look up its exact public IP and query port in the Steam Web API.
---

If players can connect by IP but cannot find your ReHLDS server in Steam's Internet list, run both checks below from outside the server's network. Use the public IPv4 address and the **UDP query port**. If the connection port differs from the query port, use the query port for both checks.

~~~mermaid
flowchart LR
  accTitle: Check the game server directly and look up the same query address in Steam
  A["Public IPv4 and query port"] -->|"UDP A2S_INFO"| B["Does the server answer?"]
  A -->|"HTTPS GetServersAtAddress"| C["Does Steam return the exact address?"]
~~~

## Send an A2S_INFO query

[A2S_INFO](https://developer.valvesoftware.com/wiki/Server_queries#A2S_INFO) is a direct UDP query for server metadata such as its name and current map. From a machine outside your server's network, query the exact endpoint with the [GameDig CLI](https://github.com/gamedig/node-gamedig#usage-from-command-line) (requires Node.js and npm). Replace the IP and port with your server's public query address. The example uses CS 1.6; for another game, choose its ID from the [GameDig game list](https://github.com/gamedig/node-gamedig/blob/master/GAMES_LIST.md).

~~~sh
npx gamedig@5.3.3 --type counterstrike16 --givenPortOnly --no-requestPlayers \
  --socketTimeout 5000 --pretty 85.234.69.217:28653
~~~

Look for `name`, `map`, and `queryPort` in the output, or an `error` field if the query fails. To repeat the comparison below, run the same command with port `28953`.

A reply shows that the query endpoint is reachable from your test machine. A timeout means no reply arrived within the configured wait. Check the address, UDP firewall and port forwarding, then try from another external network if needed.

## Look up the query endpoint in Steam

Valve's [`ISteamApps/GetServersAtAddress`](https://partner.steamgames.com/doc/webapi/ISteamApps#GetServersAtAddress) takes an IPv4 address with an optional query port and requires no API key. Query both endpoints by port first, then repeat with the bare IP to see which endpoints Steam returns for that IP.

~~~sh
endpoint='https://api.steampowered.com/ISteamApps/GetServersAtAddress/v1/'
for address in 85.234.69.217:28653 85.234.69.217:28953 85.234.69.217; do
  printf '\n%s\n' "$address"
  curl --fail --silent --show-error --max-time 10 --get "$endpoint" \
    --data-urlencode "addr=$address"
  printf '\n'
done
~~~

In the JSON response, look for your exact `IP:queryport` in `response.servers[].addr`. For Counter-Strike 1.6, the example records have `appid: 10` and `gamedir: "cstrike"`. An HTTP 200 response with `success: true` and `servers: []` means the lookup succeeded and Steam returned no matching record.

- If A2S replies and Steam returns no exact match, check the server's public or LAN mode and compare the addresses reported by the IP-only lookup.
- If Steam returns the exact address and A2S times out, check UDP reachability from your test network.
- If both checks succeed and the server is missing in the Steam client, check the game selection and active filters in the Internet tab.

## Compare the two FASTCUP Frankfurt ports

The table records a **December 11, 2026** test of two CS 1.6 CSDM endpoints published by [FASTCUP](https://fastcup.net/cs/servers/csdm). FASTCUP can change its server addresses. Check the current list before using the commands to retest either named server.

| Published endpoint at the time | A2S_INFO over UDP | Steam Web API for that exact address |
| --- | --- | --- |
| Frankfurt #2, `85.234.69.217:28653` | Replied with `FASTCUP.NET \| CSDM FRANKFURT #2` and map `aim_glock` | Matched `85.234.69.217:28653` with `appid: 10` |
| Frankfurt #1, `85.234.69.217:28953` | Timed out on two attempts | Returned `servers: []` |

The IP-only request returned `:28645` and `:28653`. It showed that Steam knew about servers on the host while the specific `:28953` lookup was empty. These checks did not establish the reason for the timeout. When checking your own server, record the test time, the exact query endpoint and the results of both requests.
