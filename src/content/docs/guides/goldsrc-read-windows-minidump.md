---
title: Collect and read a Windows GoldSrc minidump in WinDbg
description: Open a user-mode server dump, load matching PDBs, identify the exception and interpret the native stack.
---

This guide targets Windows HLDS or ReHLDS user-mode process crashes, not Windows blue screens or Linux ELF cores. You can save the dump on the server and analyse it on a separate Windows workstation.

**What you need:** WinDbg on a Windows machine, a private user-mode process dump and access to the matching executable and DLL/PDB files when available. For capture, you also need permission to monitor the target process.

**Result:** extract the exception context, a native stack and the loaded module identities without changing a running server.

## 1. Obtain the correct dump

If a `.dmp` already exists, preserve a private copy and the crashing process's exact executable and DLLs. Record timestamp, operating system, architecture, engine, Game DLL, Metamod, AMXX and module versions. Do not copy your latest binaries as substitutes.

On an isolated test server, Microsoft [ProcDump](https://learn.microsoft.com/sysinternals/downloads/procdump) can monitor the target process for an unhandled exception. Use the actual process ID (replace PID) and a private writable output directory.

~~~powershell
New-Item -ItemType Directory -Force C:\CrashLab
# Replace 12345 with the actual HLDS process ID from Task Manager.
$serverProcessId = 12345
.\procdump.exe -e $serverProcessId C:\CrashLab
~~~

Confirm the output directory has access controls appropriate for sensitive server memory. The sample assumes you have downloaded ProcDump from Microsoft and are running the command in its directory. Once attached, ProcDump waits for the configured trigger; no output file yet is not a successful capture. Check the directory after a reproduced exception and match the dump timestamp to the console log. By default this captures a mini dump; a full dump can preserve more information but consumes more disk space and may expose more private data. Monitoring needs sufficient privileges and must be planned with the server owner. If the application has its own crash handler, a capture may not occur as expected.

An alternative is [Windows Error Reporting LocalDumps](https://learn.microsoft.com/en-us/windows/win32/wer/collecting-user-mode-dumps). It can be configured per executable with `DumpFolder`, `DumpCount` and `DumpType` (1 mini, 2 full); consult the official instructions including privilege, account-specific folder ACLs and limitations for custom reporting. Do not change global registry settings on a shared production machine without coordination.

## 2. Open the dump

Install [WinDbg](https://learn.microsoft.com/en-us/windows-hardware/drivers/debugger/) and select **File → Open dump file** (the menu wording may vary by version). Choose the local dump copy.

~~~mermaid
flowchart TD
  accTitle: Windows dump analysis
  A["Windows user-mode DMP"] --> B["WinDbg opens dump"]
  B --> C["Load Windows and exact application symbols"]
  C --> D["Inspect exception and stack"]
  D --> E{"Private symbols available?"}
  E -->|Yes| F["Source/function-level evidence"]
  E -->|No| G["Module and offset only where possible"]
~~~

In the debugger command window:

~~~text
.symfix
.sympath+ C:\CrashLab\symbols
.reload /f
!analyze -v
.ecxr
kv
lm
~~~

| Command | What to look for |
| --- | --- |
| `.symfix` | A path to Microsoft public symbols. |
| `.sympath+` and `.reload /f` | Add the private symbol store and request symbol loading. |
| `!analyze -v` | Exception and suggested failure location. |
| `.ecxr` | Recorded context at the exception, when available. |
| `kv` and `lm` | Stack frames and module inventory, including symbol quality. |

Set the path to your actual local PDB store. The Microsoft symbol server supplies Windows symbols, not every third-party GoldSrc DLL. ReHLDS [documents optional swds.pdb](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/README.md#how-can-use-it); use the one from the identical binary build. Keep matching PDBs for the Game DLL and native modules when available. `lm` lists modules; `lmv m swds` can show details for a loaded module named swds if present. `.ecxr` selects the recorded exception context when the dump has one; it may fail on a dump without an exception.

## 3. Interpret the result

Look at the exception code and arguments, the faulting instruction, and the called modules. For example, an access violation (`0xC0000005`) may involve a read, write or execute operation. In a Windows access violation report, the first exception parameter commonly distinguishes a read (0), write (1), or execute (8); the second is the target address, as described in [Microsoft's access violation explanation](https://learn.microsoft.com/en-us/shows/inside/c0000005). Read the debugger's decoded exception details, not only the hex exception code. The exception code alone does not identify which plugin is at fault. A suspected failing module reported by automatic analysis is a lead, not a verdict.

For illustration, imagine the debugger reports an access violation in `example_module.dll`, with a symbolic cleanup function followed by an engine map-transition frame. Preserve the exception context and those two modules' details. If the stack gives only `example_module+0x1234`, record the offset and exact image identity rather than assigning a source function name. These are hypothetical examples, not real crash output.

If stack frames are missing, the debugger reports mismatched symbols, or the mini dump lacks the needed memory, preserve the error and collect a richer dump in an isolated test if appropriate. Do not force mismatched PDB loading to obtain a nicer-looking trace.

Share reviewed text evidence first, not the dump or complete memory. See [WinDbg user-mode dump analysis](https://learn.microsoft.com/en-us/windows-hardware/drivers/debugger/analyzing-a-user-mode-dump-file), [symbol paths](https://learn.microsoft.com/en-us/windows-hardware/drivers/debugger/symbol-path), and [how to isolate a crash](../goldsrc-isolate-map-change-crash/).
