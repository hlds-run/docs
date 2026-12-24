---
title: Collect a GoldSrc Linux core dump
description: Preserve evidence of a native HLDS or ReHLDS crash before the server restarts or updates.
---

Use this guide on a Linux dedicated server that exits unexpectedly. If you have only a Steam minidump, follow [the minidump guide](../goldsrc-read-linux-minidump/) instead. Work on an isolated reproduction server whenever possible.

**What you need:** permission to read the server process information and a private place to store artifacts; ideally shell access to a reproduction host. On managed hosting, the provider may be the only party able to retrieve a core.

**Result:** a preserved crash artifact (or a clear reason none exists), the build inventory, and its matching log excerpt.

## 1. Record the running build before it changes

In the server console, capture the time and map, then the commands available in your installation:

~~~text
version
game version
meta version
meta list
amxx version
amxx modules
amxx plugins
~~~

`game version` is a ReGameDLL_CS command and the remaining add-on commands require their components. Record unavailable commands rather than pretending they ran. Keep the actual launch command and working directory, OS version, architecture, and data from the hosting panel. Remove credentials before sharing.

On the Linux host, identify the real executable, not the restart shell script. Substitute the actual numeric process ID in the example below. The process command line may contain credentials; review it privately.

~~~sh
ps -eo pid,comm,args | grep '[h]lds'
# Replace 12345 with the actual HLDS process ID.
PID=12345
readlink "/proc/$PID/exe"
grep 'Max core file size' "/proc/$PID/limits"
cat /proc/sys/kernel/core_pattern
~~~

The last two commands tell you whether the process has a core-size limit and how the OS routes core dumps. A nonzero limit alone does not guarantee a file. Preserve the executable and loaded shared objects from this exact build, together with symbols and configuration relevant to reproducing the crash. Avoid publishing private files.

## 2. Choose the supported capture path

Run the export from a private working directory. Before writing `server.core`, choose a unique name if you already have a saved file, and set a restrictive umask (for example `umask 077` in your private shell).

~~~mermaid
flowchart TD
  accTitle: Choose how to collect the Linux core
  A["Inspect process limits and core_pattern"] --> B{"systemd-coredump in use?"}
  B -->|Yes| C["Find exact crash in coredumpctl"]
  B -->|No| D["Check path or configured crash collector"]
  C --> E{"Dump present?"}
  D --> E
  E -->|Yes| F["Export core privately and preserve binaries"]
  E -->|No| G["Ask host or configure isolated reproduction"]
~~~

On a systemd host with systemd-coredump enabled, list crashes and inspect the entry for the correct timestamp and PID. Use the actual numeric PID; PID reuse can produce multiple entries, so narrow by time where necessary.

~~~sh
coredumpctl list hlds_linux
# Use the crashed PID recorded by the collector, not a new restarted PID.
CRASH_PID=12345
coredumpctl info "$CRASH_PID"
coredumpctl --output=server.core dump "$CRASH_PID"
file server.core
~~~

If your server executable has a different name, use that name. `coredumpctl info` identifies whether the core was stored, truncated, deleted, or inaccessible. If the listing contains more than one entry with the same PID, also add `--since` and `--until` options matching the logged crash time. A missing core cannot be recovered from a text stack alone. The following example illustrates how to decide what to do next; it is not output from an actual server.

| Collector result | Next step |
| --- | --- |
| `present` or `journal` | Export to a private file and verify its type. |
| `truncated` | Preserve it, but expect incomplete memory and ask about capture size limits. |
| `missing`, `none` or permission error | Preserve the metadata and ask the host for access or another controlled capture. |

See [coredumpctl](https://www.freedesktop.org/software/systemd/man/latest/coredumpctl.html) for the applicable options.

Without systemd-coredump, consult your distribution or hosting provider's crash collection mechanism. In a private shell that starts an isolated test server, `ulimit -c unlimited` sets the soft limit for that shell and its children if the hard limit allows. It does not change an already running process, a service supervisor's limits, or the kernel's core destination. Inspect those settings first; do not globally change production host configuration just to test one server.

Some HLDS distributions support a `-debug` option in the launcher. Inspect the actual launcher script and installed debugger; the option does not ensure the resulting core is complete. A Steam crash-upload message may refer to a minidump rather than an ELF core.

## 3. Preserve and verify

- Match the dump timestamp to the console log and record the terminating signal or exit status.
- Check the file format with `file`; do not infer format from extension.
- Save the matching executable, module binaries, symbols, and a list of their hashes where feasible. Record the architecture of each binary.
- Restrict access to the dump and capture directory; do not overwrite or publicly upload the original. Ask the provider for a private copy if it controls the host.

A healthy verification result is a nonempty ELF core that corresponds to the recorded executable and crash time. A file with an MDMP signature belongs to the [minidump workflow](../goldsrc-read-linux-minidump/); a zero-byte or missing file is not a successful capture.

If you have the core and its matching binaries, move on to [reading the stack in GDB](../goldsrc-read-gdb-backtrace/). If the provider cannot retain dumps, capture the version inventory, timestamp and exit reason, and reproduce in a private environment.

Further reading: [systemd-coredump](https://www.freedesktop.org/software/systemd/man/latest/systemd-coredump.html), [Linux core dump rules](https://man7.org/linux/man-pages/man5/core.5.html).
