---
title: Reproduce a GoldSrc native failure under GDB
description: Set breakpoints, inspect threads and variables, and reproduce engine or native-module faults on a private server.
---

Use this guide if you can reproduce a failure on a private Linux HLDS or ReHLDS installation. If you already have a crash core and cannot reproduce it, start with [post-mortem GDB analysis](../goldsrc-read-gdb-backtrace/). Do not attach to an active public server without planning for downtime: breakpoints and attach operations can stop the game loop.

**What you need:** a Linux machine with GDB and a C compiler, then an isolated GoldSrc server with a known build and permission to debug it. Install GDB from your distribution's normal package channel. For example, on Debian/Ubuntu, an administrator on a test machine can install `gdb` and `build-essential`. On managed hosting, do not request extra process privileges just to debug an unrelated process.

**Result:** stop a small program at a known function, inspect its stack and arguments, then apply those skills to a private server.

## 1. Learn the controls before debugging a server

The following complete C program is a local practice example, not a GoldSrc plugin. It lets you observe a function call without modifying the server.

~~~c title="debug-demo.c"
#include <stdio.h>

static int adjust_score(int score, int delta)
{
    return score + delta;
}

int main(void)
{
    int score = adjust_score(10, 5);
    printf("score=%d\n", score);
    return 0;
}
~~~

~~~sh
cc -g -O0 -o debug-demo debug-demo.c
gdb -nx -iex "set auto-load off" ./debug-demo
~~~

Before running anything, enter `info functions adjust_score` and `list adjust_score`. You should see the function declaration and source lines from your compiled example. If those are missing, confirm the file and compilation flags. This also lets you locate a function offline when execution is unavailable.

At the GDB prompt:

~~~text
break adjust_score
run
bt
info args
print score
print delta
finish
continue
quit
~~~

The expected values are 10 and 5, and the program prints `score=15`. The output below is illustrative; addresses and thread messages depend on the machine and GDB version.

~~~text
Breakpoint 1, adjust_score (score=10, delta=5) at debug-demo.c:5
#0  adjust_score (score=10, delta=5) at debug-demo.c:5
#1  main () at debug-demo.c:10
$1 = 10
$2 = 5
score=15
~~~

| Command | What it does |
| --- | --- |
| `break adjust_score` | Sets a breakpoint on the named function. |
| `run` | Starts the program being debugged. |
| `bt` | Shows the live call stack at the current stop. |
| `print score` | Evaluates a variable in the selected frame. |
| `finish` | Continues until the current function returns, unless another stop intervenes. |
| `continue` | Resumes the stopped program. |

If GDB reports `ptrace: Operation not permitted`, the environment disallows live process debugging. For example, restricted containers may prevent it even when the debugger is installed. Move the exercise to an authorized private machine; do not weaken a shared host's security settings. A saved core can still be analysed offline.

`next` steps over a source-level call; `step` enters it when source information is available.

## 2. Open the private server

Copy the actual startup arguments and environment from the reproduction installation, and start the executable under GDB from the correct working directory.

~~~sh
gdb -nx --args ./hlds_linux -game cstrike +map de_dust2 +maxplayers 4
~~~

This is an example command for a private Counter-Strike server; preserve library search paths and other launcher-supplied settings from your installation. Use a private test host or network isolation rather than exposing the reproduction server. For other mods, adjust the game and starting map.

~~~text
set breakpoint pending on
run
~~~

You may need to interrupt with Ctrl+C while the server is running in GDB, inspect `info sharedlibrary`, then set a breakpoint on the actual native function you identified in a prior stack or the source for that exact build. Use `info functions FUNCTION` for a known function name, and `break FUNCTION` to stop there; replace FUNCTION with your target. Pending breakpoints are useful when the Game DLL or module is not loaded yet. Don't set a general per-frame breakpoint on a busy server.

~~~mermaid
flowchart TD
  accTitle: GDB reproduction cycle
  A["Private server with matching test build"] --> B["Break on a specific native function"]
  B --> C["Reproduce the action"]
  C --> D["Inspect arguments, frames and threads"]
  D --> E["Resume, detach or stop cleanly"]
  E --> F["Record evidence and repeat one change"]
~~~

At a stop, inspect `bt`, `info args`, `info locals` and `info threads`. Use `info breakpoints` to verify whether your breakpoint resolved; a pending marker means the function is not yet resolved, not that it has been hit. If a breakpoint fires too often, interrupt and disable that particular breakpoint rather than repeatedly stopping the server. If a reproducible crash occurs, keep the full thread stack via `thread apply all bt`. Don't infer from one optimized-out local.

For a hang on a private server that is already running, attach using `gdb -nx -p PID` only with the required OS permissions and an appropriate maintenance window. Take thread stacks, then use `detach` to release the attached process and verify it resumes. A native breakpoint does not provide a Pawn source-level trace; for that see [the Pawn debugger guide](../amxx-debugger-guide/).

## 3. Record what you learned

A successful exercise means you reached the breakpoint, identified its caller and read the expected arguments. A successful server investigation means you can repeat a stop at a specific relevant function or capture a fault with its stack. It does not imply the bug is fixed.

Capture the exact versions, action, signal or stopped function, relevant stack and expected behavior. Change one variable at a time: do not rebuild all modules while changing the map and plugins simultaneously. A successful reproduction on debug binaries may differ in timing from the original release, so keep that difference visible.

See the official [GDB breakpoints](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Breakpoints.html) and [GDB backtrace](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Backtrace.html) documentation.
