---
title: What a GoldSrc crash dump can tell you
description: Distinguish Pawn errors, native crashes, freezes, and incomplete evidence before choosing a debugger.
---

When a GoldSrc server stops responding, the last message printed is not necessarily the cause. The process may have crashed in native code, aborted on an internal consistency check, exited normally, or remained alive but blocked. Each situation needs different evidence.

In this series we refer to the dedicated server, not the client or the Source engine. See [GoldSrc server plugin layers](../goldsrc-server-plugin-layers/) for the difference between the engine, Game DLL, Metamod, AMX Mod X, native modules, and Pawn plugins.

~~~mermaid
flowchart TD
  accTitle: Choose crash evidence from the observed failure
  A["Server problem"] --> B{"Process still running?"}
  B -->|"Yes"| I{"Still responding?"}
  I -->|"No"| C["Hang or slow frame: inspect threads"]
  I -->|"Yes, Pawn error"| E["AMXX error log and Pawn trace"]
  I -->|"Yes, other symptom"| J["Inspect logs and reproduce the behavior"]
  B -->|"No"| D{"Exit or exception?"}
  D -->|"Native exception or abort"| F["Core or minidump plus matching binaries"]
  D -->|"Killed or normal exit"| G["Supervisor and OS event logs"]
  F --> H["Symbolize stack and compare reproductions"]
~~~

A Pawn runtime error can be logged without ending the process; if the server is still running, use the [Pawn debugger guide](../../guides/amxx-debugger-guide/) and AMXX debug traces first. A native crash may occur in the engine, a Game DLL, the VM, a module, or a library called by one of them. A Pawn stack and a native thread stack are not equivalent.

## Recognize the symptom first

| Observation | First evidence to look for | What it does not prove |
| --- | --- | --- |
| AMXX reports a runtime error, players stay connected | Pawn debug trace and the plugin name | A native engine crash |
| Process exits with SIGSEGV on Linux or a user-mode access violation on Windows | Crash artifact and faulting thread | Which caller introduced the bad pointer |
| Process exits with SIGABRT or allocator diagnostics | Crash artifact and stack at detection | Where the heap was originally corrupted |
| Process is alive but clients time out | Thread snapshots, system resources, server frame timings | That a native crash occurred |
| Process disappears while a supervisor restarts it | Exit status, OS events, container/host logs | That a plugin was responsible |

A **thread** is an independent execution path. A **stack frame** describes one active function invocation. A **symbol** connects a machine address to a named function, and may provide source lines and variable information. The debugger needs matching symbols and sufficient captured memory; it cannot retrieve facts that were never recorded.

## Three different artifacts

| Artifact | Usually contains | Open with |
| --- | --- | --- |
| Linux ELF core | Registers, thread state, and selected process memory | GDB with matching executable and shared objects |
| Minidump (MDMP) | A subset of memory, module metadata, exception and thread records, depending on producer and options | WinDbg for Windows user-mode dumps; compatible Breakpad/Crashpad tooling for Linux-generated minidumps |
| Text log or stack trace | What the program or debugger managed to record | Text editor; symbolize if build identity is available |

A Windows minidump is a user-mode process artifact here, not a system BSOD dump. A Linux crash reporter can also produce a minidump: the same broad container family does not make Windows-only analysis commands meaningful for Linux.

A file named `.dmp` is not proof of its format or originating operating system. Inspect the producer, file header, and recorded platform. An attempted Steam crash upload is also not proof that the file remains available on disk.

## Where the stack stops is not necessarily where the bug started

Imagine a map change calls a cleanup routine, which calls the allocator. The allocator detects a damaged heap and deliberately aborts. The stack can show that cleanup triggered detection; it does not identify the earlier write that damaged memory. Conversely, an access violation in a native function may provide a much narrower lead, especially if the first relevant frame identifies the module and source line. Neither is proof until checked.

A real example is [ReHLDS issue #1221](https://github.com/rehlds/ReHLDS/issues/1221): a level change ended with allocator diagnostics, several modules had recently changed, and there was no retained dump or backtrace. The report does not establish which component corrupted memory. The right next step is reproducible evidence, not an arbitrary plugin removal or an engine patch.

## The crash-analysis path

You do not need to use every tool in order. If you have an existing dump, skip directly to the corresponding reader. If you have never used a debugger before, start with the small local GDB exercise in step 3. If all you have is a report of intermittent map changes, begin with step 6 and capture evidence during the next occurrence.

1. [Collect a Linux core dump](../../guides/goldsrc-collect-linux-core-dump/).
2. [Read a Linux core in GDB](../../guides/goldsrc-read-gdb-backtrace/).
3. [Reproduce a failure under GDB](../../guides/goldsrc-debug-live-with-gdb/) in an isolated server.
4. [Read a Linux-generated minidump](../../guides/goldsrc-read-linux-minidump/) if a minidump is all you have.
5. [Collect and inspect a Windows user-mode dump](../../guides/goldsrc-read-windows-minidump/).
6. [Isolate a map-change crash and prepare a report](../../guides/goldsrc-isolate-map-change-crash/).

A dump is sensitive: it can include passwords, player data, server paths and private configuration. Keep originals access-controlled; share only necessary, reviewed excerpts unless a trusted maintainer explicitly needs a private dump. For every analysis, keep the exact binary and its debug symbols, not just the current release.

See the [GDB core-file documentation](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Files.html), [Microsoft user-mode dump documentation](https://learn.microsoft.com/en-us/windows-hardware/drivers/debugger/analyzing-a-user-mode-dump-file), and [Breakpad Linux guide](https://chromium.googlesource.com/breakpad/breakpad/+/HEAD/docs/linux_starter_guide.md).
