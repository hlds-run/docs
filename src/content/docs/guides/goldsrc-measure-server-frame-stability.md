---
title: Measure GoldSrc server frame stability
description: Compare ReHLDS frame intervals, frame duration and callback cost with percentiles, threshold counts, and repeatable load tests.
---

Goal: find out whether a plugin change reduces **stalls players can feel**, rather than simply increasing average server FPS. Start with [what blocks a server frame](../../concepts/goldsrc-server-frame-budget/) if you haven't traced the frame yet.

## 1. Capture the right signal

Measure each stream with a monotonic timer and name it by what you actually measured. These are three different distributions; collect them independently.

| Stream | Start and stop | What it tells you |
| --- | --- | --- |
| **Server frame interval (cadence)** | From the start of one sampled server frame to the next start. Ignore the first sample, which has no previous frame. | How regularly frames begin, including idle waits, rate limits, scheduling delay and intervening work. Not CPU time or network latency. |
| **Server frame duration** | Around the body of the server frame on the same thread. | Time inside the measured region, including blocking waits and possible OS preemption. This is not pure CPU time. |
| **Callback duration** | From entry to return of one named hook. Track call counts by phase and, when possible, total callback time per frame too. | What one call costs and how repeated calls accumulate. Don't sum nested measurements as if they were independent. |

On an instrumented ReHLDS test build, the [`SV_Frame` hook chain](../../reference/rehlds/rehlds_api/IRehldsHookchains--SV_Frame-e3b0c44298fc/) is a practical native boundary: timestamp at entry, run the downstream chain once, timestamp after it returns. A wrapper sees work within its position in that chain, not work done before it gets control, and not the whole host frame. The [pinned server loop](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L8117-L8142) also has an inactive-server early return. Take samples only during your planned active window. For elapsed timing, use a monotonic clock such as C++ `std::chrono::steady_clock`; the pinned Linux engine [uses `CLOCK_MONOTONIC`](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sys_dll.cpp#L600-L612). Do not use Pawn's [`get_gametime`](../../reference/amxx/amxmodx/get_gametime/) to time callback execution. Game time may not move during the call. A [`FM_StartFrame`](../../reference/amxx/fakemeta_const/enum-L398/#fm_startframe) observer only measures time inside your observer or the interval between occurrences of that physics callback, not the whole server frame.

Store samples in a preallocated buffer or increment fixed histogram buckets. Avoid per-frame logging, formatting, sorting, network writes or unbounded allocation in the sampler. Dump after the measured window; track overwritten or dropped samples. Use a separate run for detailed hot-hook timing and check that instrumentation itself does not move your top-line numbers.

~~~mermaid
flowchart TD
  accTitle: Where to take timestamps for frame and callback metrics
  A["Frame A starts"] --> B["Hook enters"]
  B --> C["Hook returns"]
  C --> D["Measured frame body finishes"]
  D --> E["Frame B starts"]
  A -. "Frame interval ends at B" .-> E
  A -. "Frame duration ends here" .-> D
  B -. "Callback duration ends here" .-> C
~~~

## 2. Compare equal workloads and label match phases

Use the same engine build, map, plugins, player count, representative command traffic, frame-rate settings and machine. A quiet server with idle bots is not a substitute for a busy match. Warm up both variants equally and exclude map-load warm-up from the steady-state comparison. Run baseline and candidate several times. Mark live play, round transition, and intentional outage windows separately; a rare transition spike can disappear in a long aggregate.

## 3. Report the tail and how often the budget is missed

For each signal and window, record sample count, window duration, p50, p95, p99, max, and the number and proportion over a named threshold. An expected cadence of 100 Hz is one frame every 10 ms, but choose the threshold from the actual configuration and document it. For frame duration, reserve headroom for scheduling and other work, rather than treating the entire interval as an acceptable CPU budget. Keep max and a timeline or spike markers so clusters of slow frames aren't lost. Even a low p99 can hide rare but noticeable stalls; retain the absolute count.

Compare 100 intervals of 10 ms with 96 intervals of 9 ms and four of 11, 15, 45, and 65 ms. Both average 100 FPS over their observed intervals. Yet the first run's p99 is 10 ms and the second's is 45 ms. With only 100 samples, the top one or two observations dominate the tail. This is an illustration, not enough data to establish a stable p99.

This offline example reads a file with one numeric **millisecond** sample per line. Run it separately per metric and phase. It uses nearest rank: after sorting, p99 is the item at rank `ceil(0.99 × n)`, with ranks starting at one. Use the same definition for baseline and candidate.

~~~python
from math import ceil, isfinite
from pathlib import Path
from sys import argv

values = sorted(float(line) for line in Path(argv[1]).read_text().splitlines() if line.strip())
threshold = float(argv[2])
if not values or not isfinite(threshold) or threshold < 0 or any(not isfinite(x) or x < 0 for x in values):
    raise SystemExit("Need finite, non-negative milliseconds")
for percent in (50, 95, 99):
    print(f"p{percent}: {values[ceil(percent * len(values) / 100) - 1]:.3f} ms")
over = sum(x > threshold for x in values)
print(f"n={len(values)}, max={values[-1]:.3f} ms, >{threshold:g} ms: {over} ({over / len(values):.2%})")
~~~

## 4. Narrow down the cause before tuning

If cadence worsens while measured server frame duration stays stable, check host scheduling, rate limiting, competing processes and work outside your measured boundary. If the measured frame gets slower, compare the affected phase and its callback counts; isolate the suspected plugin on a test server and repeat. If round-end spikes correlate with SQL completion, check both outstanding requests and callback/parsing time. A slow external dependency and a costly game-thread callback are different fixes. See the [round statistics guide](../amxx-flush-round-stats/) for a bounded design. If more data is being sent or rendered, [compare client traffic separately](../goldsrc-compare-client-traffic/) rather than diagnosing from server pacing alone.
