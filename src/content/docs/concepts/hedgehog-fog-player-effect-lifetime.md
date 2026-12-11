---
title: How Hedgehog Fog tracks timed player effects
description: Separate activation, extension, expiry, and cleanup in the AMXX Modding Kit Player Effects API.
---

A timed status effect has two jobs: apply a change to the player, and remove that change when it no longer belongs there. Hedgehog Fog's Modding Kit centralizes the second job. A named effect supplies callbacks; the API keeps duration and end time for each player/effect pair and calls the removal hook for expiry or lifecycle cleanup.

## An extension is not a second application

[The setter][setter] distinguishes an inactive slot from an active effect using the stored duration. It refuses to enable an effect for a player who isn't alive. On the first activation the invoke callback must accept before the module updates its stored state. A finite duration sets the deadline to current game time plus the duration; the value `-1.0` denotes an unlimited effect in this implementation. For an already active finite effect, an allowed extension adds time to the *existing deadline*, rather than applying the effect again or resetting the clock.

| Game time | Request | Result in the finite extension case |
| --- | --- | --- |
| 20.0 | Apply for 5 seconds | Invoke once; deadline 25.0 |
| 24.0 | Extend by 3 seconds | Keep the current effect; deadline 28.0 |
| At or after 28.0 | Next update sees the deadline | Attempt revoke with the expiry reason |

The module obtains time via [`get_gametime`](../../reference/amxx/amxmodx/get_gametime/). Its [initialization][timer] starts one repeating task, and the [update loop][tick] visits player slots and effect definitions, skipping inactive and unlimited entries before checking the deadline. The 0.1-second interval is not a guarantee of exact wall-clock timing. It trades a bounded periodic scan for avoiding one engine task per active pair.

~~~mermaid
flowchart LR
    Active["Effect active"] --> Trigger["Expiry or lifecycle hook"]
    Trigger --> Revoke{"Allow revocation?"}
    Revoke -->|"Yes"| Cleared["Clear duration and deadline"]
    Revoke -->|"No"| Active
~~~

## Cleanup is a transition with a result

The [revoke callback][callbacks] is called before the active fields are cleared. Returning a handled result from that callback vetoes the transition; it must not be used by accident to mean a routine success. Death, disconnect, and round initialization all request revocation through the [lifecycle hooks][cleanup]. On an uncomplicated successful revoke, the setter zeros both duration fields. The optional [`StatusIcon`][icon] message is updated after the transition, so the icon does not establish whether the effect exists.

For a new plugin with the same design, make reversal idempotent and avoid treating the player slot as a permanent account identity. Check the [player session guide](../../guides/amxx-player-session-state/) for delayed work that outlives a connection. Use a single place to own effect state; do not make an icon or a task's existence a second source of truth.

[setter]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-effects/api_player_effects.sma#L180-L240
[timer]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-effects/api_player_effects.sma#L38-L48
[tick]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-effects/api_player_effects.sma#L161-L172
[callbacks]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-effects/api_player_effects.sma#L283-L303
[cleanup]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-effects/api_player_effects.sma#L120-L157
[icon]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-effects/api_player_effects.sma#L242-L254
