---
title: Isolate a GoldSrc crash during a map change
description: Compare repeatable transitions and prepare a useful crash report without guessing which plugin caused memory corruption.
---

Use this guide after recording the failure and collecting a [Linux core](../goldsrc-collect-linux-core-dump/) or [Windows dump](../goldsrc-read-windows-minidump/). If the process is still alive, it might be a hang instead; capture a thread stack on an isolated reproduction server.

**What you need:** a private copy of the server stack, recorded versions and a baseline transition. A crash report helps but is not mandatory if you can reproduce the problem.

**Result:** a comparison that narrows the responsible component, or an honest record of why the evidence is insufficient.

## 1. Build a comparison you can repeat

In [ReHLDS #1221](https://github.com/rehlds/ReHLDS/issues/1221), a server aborted after a de_nuke match with allocator diagnostics. Several installed components had changed, earlier map transitions were successful, and the operator could not retrieve a minidump. The report explicitly did not identify which component first damaged memory. This is a useful diagnostic scenario, not a confirmed engine bug.

Copy the exact engine, Game DLL, add-ons and configurations to a private reproducible installation. Record a known failing transition and a comparable successful transition. Use a fixed start map, destination map, trigger (round-end or explicit changelevel), and load. Don't assume those paths are equivalent. Keep an unmodified backup.

| Trial | Components | What to compare |
| --- | --- | --- |
| A | Original failing setup | Can the same map transition reproduce? |
| B | Engine and compatible Game DLL, no Metamod add-ons | Does failure persist without add-ons? |
| C | Metamod and AMXX with minimal compatible setup | Does the native failure return? |
| D | Add groups of optional plugins/modules and their dependencies | Can one group consistently change the outcome? |

Use `changelevel de_nuke` in the private server console only if an explicit map command is the failing path. For a failure during round end, reproduce the round-end path instead; the engine can perform different callbacks and cleanup.

The table below is illustrative. If all trials on the same baseline are independent and consistent, this pattern narrows the next experiment; it does not prove a particular plugin is defective.

| Example trial | Failing transitions / attempts | Meaning |
| --- | --- | --- |
| Original test stack | 4 / 10 | Baseline is intermittently reproducible. |
| Minimal compatible stack | 0 / 10 | No failures observed; not proof of elimination. |
| Minimal + one suspect dependency group | 4 / 10 | Group is worth inspecting and splitting. |

An intermittent failure needs repeated comparable transitions and trial counts; a single successful map change is not proof of a fix. If a set of plugins depends on one module, keep that dependency relationship while narrowing the test. Do not alter production plugin lists while the server is serving players.

~~~mermaid
flowchart TD
  accTitle: Isolate failure using comparable trials
  A["Record failing transition"] --> B["Repeat unchanged baseline"]
  B --> C{"Reproducible?"}
  C -->|No| D["Collect more evidence; record intermittency"]
  C -->|Yes| E["Private minimal compatible stack"]
  E --> F["Restore one dependency group at a time"]
  F --> G["Compare repeat counts and native traces"]
  G --> H["Report evidence, not guessed cause"]
~~~

## 2. Compare the native evidence

An allocator error at level change can be caused by an earlier invalid memory write, use-after-free, double free or other memory corruption; the message alone does not establish which. A symbolized trace shows the call path where the failure was detected. Use the [GDB backtrace guide](../goldsrc-read-gdb-backtrace/) or [WinDbg guide](../goldsrc-read-windows-minidump/) to find what the dump actually supports.

If you maintain the native module, reproduce on a matching test build with suitable diagnostic instrumentation (for example sanitizers supported by your toolchain). Instrumentation can alter timing and behavior, so report the build and compare it with the original release. A Pawn-level runtime error is a different diagnostic path; do not conclude the engine is broken simply because an AMXX error precedes the native abort.

## 3. Prepare the report

Use this template; paste real captured values rather than placeholders when reporting.

~~~text
Game / OS / target architecture:
Engine version and commit:
Game DLL version and commit:
Metamod / AMXX / native module versions:
Recent changes:
Start map, destination map, exact transition:
Expected result:
Observed result, signal/exception, timestamp:
Reproduction count / attempts (baseline and reduced setup):
First relevant symbolized native frames:
Symbol quality and dump availability:
Redacted console excerpt:
~~~

Include actual module hashes if version strings are ambiguous, list failed diagnostic steps, and preserve the original dump privately. Do not attach RCON credentials, API tokens, player identifiers, full process memory or private config to a public issue. If there is no dump, say exactly that.

Before filing the issue, check that a maintainer could reproduce your test from these facts. A good report identifies what changed, the actual failing transition, the signal or exception and stack quality. A weaker report says only that the server crashed after an update. If evidence is insufficient, ask for diagnostic assistance rather than assigning blame.

Report the reproducible evidence to the component's upstream tracker when the evidence points to it; otherwise leave the responsible component unresolved. Compare with the [AMX Mod X issue reporting guidance](https://github.com/alliedmodders/amxmodx/issues) and [ReHLDS issue tracker](https://github.com/rehlds/ReHLDS/issues).
