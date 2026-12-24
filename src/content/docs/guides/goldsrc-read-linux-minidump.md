---
title: Inspect a Linux GoldSrc minidump
description: Choose a minidump reader and match symbol identifiers instead of passing an MDMP file directly to GDB.
---

A GoldSrc crash log can mention a `crash_*.dmp` file and an upload attempt. That does not establish that the upload completed or that the file is still available. If possible, retrieve a private copy from the host or provider before the server restarts.

## 1. Identify the artifact

~~~sh
file crash-example.dmp
od -An -tx1 -N4 crash-example.dmp
~~~

The example filename is a placeholder for your dump. A normal minidump begins with bytes `4d 44 4d 50` (MDMP); an ELF core begins with `7f 45 4c 46`. This does not establish the platform or that all required streams are valid. Identify the originating operating system and producer from the crash context and reader output.

~~~mermaid
flowchart TD
  accTitle: Linux minidump evidence path
  A["Crash log names a dump"] --> B{"File can be retrieved?"}
  B -->|No| C["Record missing artifact and reproduce"]
  B -->|Yes| D{"Format?"}
  D -->|"ELF core"| E["GDB with matching binaries"]
  D -->|"MDMP, Linux producer"| F["Compatible minidump stack walker"]
  F --> G["Read modules and symbol identifiers"]
  G --> H["Add matching symbols and rerun"]
~~~

For an ELF core use [GDB](../goldsrc-read-gdb-backtrace/). A Linux-generated MDMP is not a native ELF core, so opening it with GDB as if it were one is not the normal workflow.

## 2. Read the minidump

Use a compatible tool built from a trusted distribution or upstream source, such as Google Breakpad's `minidump_stackwalk`. This assumes the relevant streams and architecture are supported; compatibility with every Valve dump is not guaranteed.

~~~sh
minidump_stackwalk crash-example.dmp > unsymbolized.txt 2>&1
~~~

Check the reported operating system, CPU architecture, crashing thread, crash reason, and loaded modules. If no valid thread stack is present, preserve the error and don't manufacture a traceback.

## 3. Supply matching symbol files

The upstream Breakpad [Linux starter guide](https://chromium.googlesource.com/breakpad/breakpad/+/HEAD/docs/linux_starter_guide.md) shows `dump_syms` and the symbol-store layout. For an exact matching Linux binary with suitable debug information:

~~~sh
dump_syms ./engine_i486.so > engine_i486.so.sym
head -n 1 engine_i486.so.sym
~~~

The first line has the form `MODULE OS CPU IDENTIFIER NAME`. Use the actual NAME and IDENTIFIER from that line, cross-check them against the dump's module records, then place the file at `symbols/NAME/IDENTIFIER/NAME.sym` for Breakpad. Repeat for other relevant modules if you have the exact binaries and debug information.

~~~sh
minidump_stackwalk crash-example.dmp symbols/ > stack.txt 2>&1
~~~

A symbol file from a different build cannot safely convert the reported addresses into source lines. The absence of Valve private symbols may prevent more than module-plus-offset analysis.

## 4. Know when to stop

A minidump may contain only limited stack memory and registers. Depending on producer, platform and contents, it may not support full variable inspection. Chromium documents [minidump-to-core conversion](https://chromium.googlesource.com/chromium/src/+/main/docs/linux/minidump_to_core.md), but this is an optional advanced technique: a converted incomplete file does not create missing memory, and it is not proof of support for every GoldSrc dump.

Preserve the original securely and review stack excerpts for private information. If the file is missing, malformed, or unsymbolizable, describe what is available and use a controlled [Linux core collection](../goldsrc-collect-linux-core-dump/) on the next reproduction.
