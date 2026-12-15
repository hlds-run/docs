---
title: What GoldSrc client file checks can tell you
description: Compare ReChecker, legacy OpenGL Detector plugins, and AMX Mod X consistency checks. Learn why a matching, unknown, or missing file is not a verdict about a player.
---

A GoldSrc server can check selected client files as part of the engine’s consistency exchange. That answers a narrow question: **what did this client report for this particular path?** It does not tell the server what code the player is running or whether a file was ever used in a match.

The distinction matters in both directions. A changed player model can be a harmless custom skin and still violate a league’s exact-file rule. A clean report can satisfy that rule without telling you anything about the rest of the client.

## Follow one file through the check

Imagine a league expects a particular version of an inert player model, `models/league/runner.mdl`. The path is fictional; no cheat samples or executable files are needed to understand the check.

1. The server chooses a path and what should count as a match. It does not request a directory listing or inspect every file.
2. The engine includes eligible checks in its consistency exchange when the client connects. The client sends consistency information for the requested entries, not a copy of every checked file.
3. The server compares the reply to its rule. A stock exact-file check and a ReChecker signature rule can react differently to the same reply because they ask different policy questions.
4. The GameDLL or plugin decides what to do: accept the report, record a mismatch for review, or enforce a clearly stated server rule.

For exact-file entries in this [pinned ReHLDS response handler](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_user.cpp#L79-L135), the hook takes a **32-bit value**, not a full 128-bit MD5 digest from the wire. The ReChecker docs use MD5 terminology for rules and allow eight hex digits. Don't confuse the representation of a signature in a config or log with how much evidence arrived from the client. The AMX Mod X model-bounds modes are a different kind of check entirely.

Consistency checks also differ from [FastDL and map resource delivery](../goldsrc-map-resource-lists/). A download source tells the client where to fetch a declared asset. It does not authenticate what the client later ran or turn that asset into an integrity check.

## Three approaches, three questions

| Approach | What it compares | What it does not establish |
| --- | --- | --- |
| AMX Mod X `force_unmodified(force_exactfile, ...)` | Checks a specified file against the server’s expected version. AMXX exposes engine-reported mismatches through `inconsistent_file`. | A mismatch identifies a policy conflict, not why a player has a different file. For models, the API also offers geometry-bounds checks instead of an exact match. |
| ReChecker on ReHLDS + Metamod | Applies rules from `addons/rechecker/resources.ini` to selected paths. A rule can distinguish a listed signature, an `UNKNOWN` result for the path, or a `MISSING` result. | The rules don't scan arbitrary directories, independently verify a client's process or classify an unlisted file as malicious. |
| Historical OpenGL Detector plugins | The name covered different AMXX projects. Danutz’s 2013 release described comparing against one selected server-side sample at a time through the precache mechanism. Mazdan’s separately documented OpenGL Detector used `filecheck.ini`. | Neither description warrants treating every OpenGL library or driver difference as cheating. Their internals and compatibility cannot be assumed identical from the name alone. |

Sources: [AMX Mod X exact-file API](https://www.amxmodx.org/api/amxmodx/force_unmodified), [consistency forward](https://www.amxmodx.org/api/amxmodx/inconsistent_file), [ReChecker settings](https://rehlds.dev/docs/rechecker/settings/), [danutz’s original release thread](https://forums.alliedmods.net/archive/index.php/t-230495.html), and [Mazdan’s OpenGL Detector thread](https://c-s.net.ua/forum/topic65675.html). The old projects are historical examples, not installation recommendations.

## Read the result before you write the rule

| Result for the league model | A defensible interpretation | What to do |
| --- | --- | --- |
| The reply matches the expected version | The selected file check passed. | Accept that check. Don't promote the result to “client is clean.” |
| The reply matches a verified denylist signature | A known signature was reported for that path. The file's use in a match was not observed. | Record the rule and build. Review the evidence before an irreversible sanction. |
| A hash is reported but is not in the list (`UNKNOWN`) | The rule set doesn't recognize the report. An official update, supported platform difference or custom asset can be enough. | Compare with clean installs of supported builds. Start with logging, not bans. |
| The check reports `MISSING` | There was no matching file report for the path under this rule. This is not a filesystem inspection. | If your rules require the asset, explain how to restore it. An optional file being absent is not a violation. |

Separate an explicit missing-file result from an unfinished check. If a connection drops before checks run, record the result as unavailable rather than counting it as a pass or violation.

## Where file checks still earn their keep

Use exact-file checks when matching versions are part of the game or event rules: a competition's curated models, a custom mod's required asset, or a migration where you want to measure how many supported clients still report the old version. Use a short, maintained list of paths and log outcomes long enough to establish a clean baseline for your supported clients.

Legacy signatures can still catch artifacts already represented by your rules. How often they catch anything useful is an empirical question for your server; there is no prevalence figure here. Behavior that leaves no relevant evidence at a checked path is outside the check’s scope. A longer denylist or a stronger digest alone does not turn a client report into independent evidence of what happened in a match.

For moderation, record the checked path, rule, client build when available, and outcome; keep only the player data needed for review. Where an exact asset is mandatory, prefer a clear correction message over a generic cheat accusation. Treat suspicious play separately, with server-side evidence and human review.
