---
title: "What an AMX Mod X server can observe about client input"
description: "Read Mistrick’s Advanced Client Checker and StrafeHack Blocker as case studies in server-visible signals, uncertainty, and defensible moderation."
---

A GoldSrc server can record a command it receives and measure movement it processes. Neither tells it what a player’s keyboard, client configuration file, or running software looks like. That distinction matters when a gameplay plugin goes from observing an event to accusing a player.

## Three observations, three different claims

| Signal | What the server can say | What it cannot conclude from this alone |
| --- | --- | --- |
| A textual client command | A command reached the server’s command path for this session. | The name identifies a particular script, or every command executed locally was visible. |
| A reply to a client ConVar query | The query returned a value, or no usable result was observed. | The reply exposes the client’s full configuration, or a missing reply proves wrongdoing. |
| Movement command and resulting game state | These input fields and movement were observed at this point in the game. | The server knows which physical action or program produced the input. |

In AMX Mod X, [`client_command`](../../reference/amxx/amxmodx/client_command/) handles the first kind of signal. A movement user command is different: it carries game input such as movement and buttons, not console text or an inventory of aliases.

## CmdChecker: interpreting responses

**Advanced Client Checker** is the in-plugin name of Mistrick’s **CmdChecker**, not necessarily a separate project. The [author’s release listing][release] identifies version 0.3.7 and links to the repository; the [pinned source][cmdchecker] identifies the same name, version and author. The label “Alias Checker” is ambiguous: [creator_52’s author-posted Aliases Checker v1.0][creator] is a different project. Use the author and source link when naming either one.

The CmdChecker snapshot combines a textual command hook, command-response checks and client ConVar queries. These are different channels of evidence. A matched response says something about the interaction the plugin observed. It does not expose the body of a local alias or explain why a player has it. Silence is especially weak: a client might not support a request, might decline it, or might disconnect before any usable result. The author’s release notes also warn about the optional command logger. This is worth reading as historical code, not as a recommendation to send probes, enable broad logging or run its punishment configuration on a live server.

## StrafeHack Blocker: measuring behavior, not inspecting a client

The [pinned StrafeHack Blocker 0.8 source][strafe] also credits Mistrick. It reads movement input in `FM_CmdStart`, uses player state and history to evaluate patterns, and can change velocity. That makes it a gameplay intervention as well as an example of a movement heuristic. The server can confirm that velocity changed after the plugin acted. It cannot infer from that intervention that the player used a specific program.

Context is part of the measurement. Different movement styles, spawn transitions, map-driven boosts, and other plugins can change the relationship between input and velocity. Those are cases to test, not claims that this particular revision mishandles all of them. The case study is useful precisely because it separates an observed pattern, the interpretation of that pattern, and a policy decision.

~~~mermaid
flowchart LR
  accTitle: A server signal is not a moderation verdict
  A["Server-observed input"] --> B{"Usable and tied to the right session?"}
  B -->|"No"| C["Record unknown"]
  B -->|"Yes"| D["Compare with benign controls and game state"]
  D --> E["Review interpretation separately from enforcement"]
~~~

## Validate a signal without punishing players

On a private server with consenting testers, keep enforcement off. Use a short-lived diagnostic that records only the category of observation, whether it was usable, and the relevant game state. Do not retain raw console text or full client settings.

- **Known benign text:** Have a tester use an ordinary, documented server command. Confirm that the diagnostic sees the command reaching the server; do not generalize that to commands executed entirely locally.
- **Missing data:** Exercise the diagnostic’s no-result path with a test fixture or a controlled disconnect. Record “unknown,” not “positive.” Confirm that session-scoped state is discarded when a tester reconnects.
- **Known benign movement:** Compare an ordinary run and jumps with a reproducible map-driven velocity change. Annotate the game state in advance and review whether the diagnostic confuses movement context with player intent.
- **Review:** Keep an observation separate from its interpretation. If a benign control raises a flag, treat that as a reason to revise the interpretation. A flag, or the absence of one, is not a verdict.

These plugins illustrate what a server-side check can be built from. Source review alone does not establish detection accuracy or compatibility with current clients.

[release]: https://hlds.run/resources/206/
[cmdchecker]: https://github.com/Mistrick/CmdChecker/blob/a2359420a753bf4959fb4baa7f1e1733d1e2d3c1/addons/amxmodx/scripting/cmdchecker.sma
[creator]: https://forums.alliedmods.net/showthread.php?p=1620710
[strafe]: https://github.com/Mistrick/AMXX-Plugins/blob/347c3332722ca299403ef0420f5bdbe1cb0bbf2f/strafehack_blocker.sma
