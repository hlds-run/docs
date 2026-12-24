---
title: Read a GoldSrc core dump in GDB
description: Identify the signal, the crashing native thread, the relevant module, and the limits of a backtrace.
---

You need an ELF core from [the Linux capture guide](../goldsrc-collect-linux-core-dump/), the matching executable, the matching loaded libraries, and GDB that supports the target architecture. A Steam minidump is a different artifact; see [Linux minidumps](../goldsrc-read-linux-minidump/).

**Result:** identify the terminating signal, the relevant thread and module, and a defensible excerpt of the stack. You may still need a separate reproduction to find the root cause.

## 1. Open a copy of the core

~~~sh
file ./hlds_linux ./server.core
gdb -nx -iex "set auto-load off" ./hlds_linux ./server.core
~~~

Use the executable named by the dump, not `hlds_run`. The two files should describe the same target architecture. GDB reports a signal or examination error at startup. Do not ignore a warning that the core may not match the executable.

If analysing on another host, preserve the original directory layout in a private staging tree. Configure the target root before opening the core, rather than allowing GDB to silently use unrelated system libraries.

~~~text
set sysroot /path/to/archived-root
file /path/to/archived-root/path/to/hlds_linux
core-file /path/to/server.core
info sharedlibrary
~~~

Here the first command names the preserved target filesystem. Start GDB with `gdb -nx -iex "set auto-load off"` for this alternative procedure; the paths are placeholders. `set solib-search-path` is an alternative for explicitly known shared-object directories. Inspect the paths actually used. Disabling automatic script loading with `-iex "set auto-load off"` avoids running debugger initialization scripts associated with examined binaries; see [GDB auto-loading](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Auto_002dloading.html).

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

| Command | Question it answers |
| --- | --- |
| `info threads` | Which native threads exist and which one is selected? |
| `bt` | What call path is recorded in the current thread? |
| `thread apply all bt` | What were other threads doing? |
| `info sharedlibrary` | Which libraries and symbol information did GDB load? |
| `frame N`, `info args`, `info locals` | What arguments and locals can be recovered for that frame? |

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

For example, consider the following invented symbolized stack (names are intentionally generic; this is not a real crash report).

~~~text
#0  allocator_abort ()             from libc.so.6
#1  release_buffer ()              from example_module.so
#2  unload_map_resources ()        from example_module.so
#3  transition_to_next_map ()      from example_engine.so
~~~

Read from frame zero outward: the runtime detected an error, a module was releasing memory, and the engine was transitioning maps. The useful lead is the module cleanup path and a reproducible transition; the first corrupting operation is not known. Use `frame 1` to inspect the first module frame where symbols permit.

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
gdb -nx -iex "set auto-load off" -batch ./hlds_linux ./server.core \
  -ex 'info sharedlibrary' \
  -ex 'thread apply all bt' > stack.txt 2>&1
~~~

Review even text output before sharing. `bt full` and local variables can contain sensitive data. The dump itself may contain credentials. First send the smallest relevant symbolized trace, signal, versions and reproduction information. If `??` frames or a truncated core prevent a conclusion, say so explicitly.

Next: [isolate a map-change crash](../goldsrc-isolate-map-change-crash/) or [reproduce under GDB](../goldsrc-debug-live-with-gdb/). See [GDB backtrace](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Backtrace.html) and [shared libraries](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Shared-Libraries.html).
