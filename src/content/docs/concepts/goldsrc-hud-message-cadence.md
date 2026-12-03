---
title: Why a GoldSrc speedometer should send fewer updates
description: See how ReSpeedometer limits HUD sends, why a callback count is not a clock, and how to budget HUD, chat, and other client messages.
---

GoldSrc can call a plugin more often than it sends updates to a particular client. A speedometer only needs to show a recent speed. Sending every intermediate reading makes the client process more messages without making the display meaningfully more useful.

## What ReSpeedometer does

[ReSpeedometer 1.1b credits PurposeLess and wopox1337](https://github.com/Brother2s/Amxx-Plugins/blob/1fae81ba3f654ce6254b757f364cf8d98ff19db6/ReSpeedometer/respeedometer.sma#L18-L33). It hooks player `PostThink` and configures `rsm_updatepersec` to **5** by default. In the [update gate](https://github.com/Brother2s/Amxx-Plugins/blob/1fae81ba3f654ce6254b757f364cf8d98ff19db6/ReSpeedometer/respeedometer.sma#L52-L83), a counter per recipient skips work before reading velocity, calculating speed, and formatting the HUD. A spectator can receive the speed of the player they're watching; the counter still belongs to the **recipient**, not the player being measured.

The divisor is `100 / rsm_updatepersec`, using integer division. At the default this allows a normal update on the twentieth eligible callback, so it only works out to five sends per second if there are 100 such callbacks per second and the send path is reached. The plugin does not measure the client's receive cadence. Also, the [below-threshold branch](https://github.com/Brother2s/Amxx-Plugins/blob/1fae81ba3f654ce6254b757f364cf8d98ff19db6/ReSpeedometer/respeedometer.sma#L85-L110) returns before resetting the counter. After the gate opens, that branch can keep calling the clear native on subsequent callbacks while the speed stays below the threshold. In pinned AMXX, [an in-game recipient's clear sends an empty HUD message](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L4373-L4388). When counting sends, count clears as well.

The useful part to carry into new code is the per-recipient gate before expensive work. Use elapsed game time for the gate and clear only when the HUD changes from visible to hidden.

## How speed becomes a color

ReSpeedometer does two jobs with two helpers. [`convertToRange`](https://github.com/Brother2s/Amxx-Plugins/blob/1fae81ba3f654ce6254b757f364cf8d98ff19db6/ReSpeedometer/respeedometer.sma#L119-L121) converts a displayed speed to a progress value from 0 to 1. [`RGBBetweenColors`](https://github.com/Brother2s/Amxx-Plugins/blob/1fae81ba3f654ce6254b757f364cf8d98ff19db6/ReSpeedometer/respeedometer.sma#L113-L117) then mixes red, green, and blue independently: start plus progress times the difference. It rounds each channel to an integer and writes into the supplied array. The [caller](https://github.com/Brother2s/Amxx-Plugins/blob/1fae81ba3f654ce6254b757f364cf8d98ff19db6/ReSpeedometer/respeedometer.sma#L85-L108) caps speed at the upper end for color; it still displays the actual speed. This work runs after the update gate.

| Speed with default settings | Progress | Default RGB |
| --- | ---: | --- |
| 40 u/s | 0 | `(255, 0, 0)` |
| 170 u/s | 0.5 | About `(128, 128, 0)` |
| 300 u/s and above | 1 | `(0, 255, 0)` |

At the midpoint, interpolating the RGB numbers gives an olive tone. To pass through bright yellow, use that color as an explicit midpoint and blend in two segments.

The range helper works for the color call's default output range, 0 to 1, provided the configured input bounds are increasing. However, the original formula doesn't correctly map to an arbitrary output range with a nonzero minimum: 15 from `[10, 20]` should give 7.5 in `[5, 10]`, while the original returns 5. For a reusable version, validate `inMax > inMin` before dividing, then use:

```text
t = clamp((value - inMin) / (inMax - inMin), 0, 1)
result = outMin + t * (outMax - outMin)
```

## Budget by what the message represents

| Message | What to keep | What to avoid |
| --- | --- | --- |
| Speed, timer, or other replaceable HUD state | The latest value per recipient; send on a fixed cadence, with an occasional renewal if the display would expire. | A backlog of readings the player no longer needs, or a clear on every callback. |
| A transient visual effect | The original event plus any genuinely useful update; narrow the audience where the effect allows it. | Repeating an effect simply because the producing hook runs frequently. |
| Chat, a menu, or another discrete notification | Send on the event, keep ordering when it matters, and summarize repeated notices only when they have the same meaning. | Treating a stream of unrelated events like a replaceable counter, or using chat to display continually changing values. |

Transport depends on the **specific API and destination**. In the pinned AMXX implementation, a targeted classic HUD or DHUD update uses the [unreliable path](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/util.cpp#L209-L247), while targeted `TextMsg` and `SayText` helpers use [`MSG_ONE`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/util.cpp#L267-L310). A [HUD sync object](../../reference/amxx/amxmodx/CreateHudSyncObj/) coordinates channel reuse; it doesn't throttle sends. If you send to several clients, track how many recipients the operation targets instead of assuming a call with a broadcast argument equals one delivery.

ReHLDS also treats two failure paths differently. The [client datagram assembly](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5029-L5048) can discard unreliable data that doesn't fit. Its [send loop](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L5234-L5266) treats a reliable-buffer overflow as a reason to drop the client, and increments choke when the channel isn't ready to send. A report of lag, choke, or a missing HUD update doesn't on its own identify which of those paths occurred or which feature caused it.

## Measure before picking a rate

1. **Start with one recipient and a low rate.** For a speed display, five update opportunities a second is a sensible starting point from the case above, not a universal safe limit. In a frequently called hook, compare [`get_gametime`](../../reference/amxx/amxmodx/get_gametime/) to a per-recipient deadline and set the next deadline to `now + interval`. After a stall, send the latest reading once; don't replay the missed intervals.
2. **Compare the visible state.** If the displayed speed and color haven't changed, skip the send until a renewal is needed. Leave a margin between the renewal deadline and the [HUD hold time](../../reference/amxx/amxmodx/set_hudmessage/) so one dropped refresh doesn't immediately blank the display. Clear once on the visible-to-hidden transition, or let a short-lived display expire if immediate removal isn't required. Reset deadlines and cached state when a player leaves or changes spectator target as appropriate.
3. **Count and compare.** Count HUD sends, HUD clears, and other notifications separately, per recipient, at the call site. Then [compare client traffic and choke on the same scene](../../guides/goldsrc-compare-client-traffic/) with the feature off and on. Record the observed display quality alongside the counters. Calls count attempted sends, not packets or delivery confirmations; the client overlay shows aggregate traffic, not the plugin responsible for each message.

Keep the lowest update rate that still looks right for the feature. If the speedometer feels smooth but the notices for other gameplay events start arriving late, compare those messages separately rather than increasing the HUD rate.
