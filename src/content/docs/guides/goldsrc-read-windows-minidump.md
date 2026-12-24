---
title: Collect and read a Windows GoldSrc minidump in WinDbg
description: Open a user-mode server dump, load matching PDBs, identify the exception and interpret the native stack.
---

This guide targets Windows HLDS or ReHLDS user-mode process crashes, not Windows blue screens or Linux ELF cores. You can save the dump on the server and analyse it on a separate Windows workstation.

## 1. Obtain the correct dump

If a `.dmp` already exists, preserve a private copy and the crashing process's exact executable and DLLs. Record timestamp, operating system, architecture, engine, Game DLL, Metamod, AMXX and module versions. Do not copy your latest binaries as substitutes.

On an isolated test server, Microsoft [ProcDump](https://learn.microsoft.com/sysinternals/downloads/procdump) can monitor the target process for an unhandled exception. Use the actual process ID (replace PID) and a private writable output directory.

~~~powershell
New-Item -ItemType Directory -Force C:\CrashLab
procdump.exe -e PID C:\CrashLab
~~~

By default this captures a mini dump; a full dump can preserve more information but consumes more disk space and may expose more private data. Monitoring needs sufficient privileges and must be planned with the server owner. If the application has its own crash handler, a capture may not occur as expected.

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

Set the path to your actual local PDB store. The Microsoft symbol server supplies Windows symbols, not every third-party GoldSrc DLL. ReHLDS [documents optional swds.pdb](https://github.com/rehlds/ReHLDS#how-to-install); use the one from the identical binary build. Keep matching PDBs for the Game DLL and native modules when available. `lm` lists modules; `lmv m swds` can show details for a loaded module named swds if present. `.ecxr` selects the recorded exception context when the dump has one; it may fail on a dump without an exception.

## 3. Interpret the result

Look at the exception code and arguments, the faulting instruction, and the called modules. For example, an access violation (`0xC0000005`) may involve a read, write or execute operation. The exception code alone does not identify which plugin is at fault. A suspected failing module reported by automatic analysis is a lead, not a verdict.

If stack frames are missing, the debugger reports mismatched symbols, or the mini dump lacks the needed memory, preserve the error and collect a richer dump in an isolated test if appropriate. Do not force mismatched PDB loading to obtain a nicer-looking trace.

Share reviewed text evidence first, not the dump or complete memory. See [WinDbg user-mode dump analysis](https://learn.microsoft.com/en-us/windows-hardware/drivers/debugger/analyzing-a-user-mode-dump-file), [symbol paths](https://learn.microsoft.com/en-us/windows-hardware/drivers/debugger/symbol-path), and [how to isolate a crash](../goldsrc-isolate-map-change-crash/).
