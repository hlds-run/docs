---
title: Read a GoldSrc core dump in GDB
description: Identify the signal, the crashing native thread, the relevant module, and the limits of a backtrace.
---

You need an ELF core from [the Linux capture guide](../goldsrc-collect-linux-core-dump/), the matching executable, the matching loaded libraries, and GDB that supports the target architecture. A Steam minidump is a different artifact; see [Linux minidumps](../goldsrc-read-linux-minidump/).

## 1. Open a copy of the core

~~~sh
file ./hlds_linux ./server.core
gdb -nx ./hlds_linux ./server.core
~~~

Use the executable named by the dump, not `hlds_run`. The two files should describe the same target architecture. GDB reports a signal or examination error at startup. Do not ignore a warning that the core may not match the executable.

If analysing on another host, preserve the original directory layout in a private staging tree and tell GDB where to find the corresponding binaries. A command such as `set sysroot /path/to/archived-root` refers to a captured target filesystem, not the analyst's unrelated current libraries. `set solib-search-path` is an alternative for explicitly known shared-object directories; follow with `info sharedlibrary` and inspect the paths actually used.

## 2. Walk the native stack

~~~text
info threads
bt
thread apply all bt
info sharedlibrary
frame 1
info args
info locals
~~~

Use `frame N` to select a frame present in your own trace. The first frame is the current instruction, subsequent frames lead back through callers. `info locals` may report unavailable or optimized-out variables. That is a limit of the captured memory/compilation, not evidence that the variable was zero.

~~~mermaid
flowchart TD
  accTitle: Native stack represents the call path at detection time
  A["#3 Engine frame"] --> B["#2 Plugin callback"]
  B --> C["#1 Native module"]
  C --> D["#0 Runtime or faulting instruction"]
  E["Earlier memory corruption is not necessarily on this stack"] -.-> D
~~~

The diagram is illustrative, not a real HLDS crash trace. In your own backtrace, look for the actual module (for example engine, Game DLL, AMXX or a native module) and frame where execution stopped. Distinguish SIGSEGV (invalid memory access is one possible cause) from SIGABRT (a deliberate abort, such as a detected allocator inconsistency). A native stack does not prove which Pawn plugin triggered the call.

## 3. Check symbol quality

~~~text
info files
info sharedlibrary
show debug-file-directory
~~~

For an ELF binary, outside GDB you can inspect `readelf -n binary.so` for a build ID if one is present and `file binary.so` for architecture and stripping information. Get debug symbols for the identical build. Matching filenames or a similar version string are inadequate. A separately built debug binary may have different addresses.

If the matching symbols are stored as separate debug files, use a directory configured by `set debug-file-directory` in GDB and check the symbol loading messages. GDB's [separate debug files](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Separate-Debug-Files.html) documentation explains the build-ID and debug-link mechanisms. Without symbols, preserve module identity, address and the build ID instead of inventing source line numbers.

## 4. Export a reviewed stack

A noninteractive alternative for a core with matching paths:

~~~sh
gdb -nx -batch ./hlds_linux ./server.core \
  -ex 'info sharedlibrary' \
  -ex 'thread apply all bt' > stack.txt 2>&1
~~~

Review even text output before sharing. `bt full` and local variables can contain sensitive data. The dump itself may contain credentials. First send the smallest relevant symbolized trace, signal, versions and reproduction information. If `??` frames or a truncated core prevent a conclusion, say so explicitly.

Next: [isolate a map-change crash](../goldsrc-isolate-map-change-crash/) or [reproduce under GDB](../goldsrc-debug-live-with-gdb/). See [GDB backtrace](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Backtrace.html) and [shared libraries](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Shared-Libraries.html).
