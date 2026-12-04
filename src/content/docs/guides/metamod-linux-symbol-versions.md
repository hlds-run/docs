---
title: Check a 32-bit Metamod plugin's Linux runtime requirements
description: Use readelf to identify direct libraries, required symbol versions, and the imports that make an i386 plugin incompatible with an older runtime.
---

A Linux plugin can have the correct ELF class and all its Metamod entry points but still fail to load. If the error says a version such as `GLIBC_2.17` is missing, copying another file with the same library name will not tell you why. Inspect the plugin together with the actual 32-bit libraries in the oldest server image you support.

This is for GoldSrc Metamod on Linux. For missing plugin entries, the wrong architecture, or a rejected attach callback, start with [Diagnose a Metamod plugin that does not load](../metamod-plugin-wont-load/).

## Read the architecture and direct dependencies

Set `plugin` to your own artifact. The example uses the AMX Mod X 1.10.0.5490 core shared object, which Metamod loads as a plugin.

~~~sh
plugin=./amxmodx_mm_i386.so

LC_ALL=C readelf -h "$plugin" | grep -E 'Class:|Machine:'
LC_ALL=C readelf -d "$plugin" | grep -E '\((NEEDED|RPATH|RUNPATH)\)'
~~~

Expect `ELF32` and `Intel 80386` for a 32-bit x86 server. `NEEDED` entries are the dependencies of **this file**, not the full dependency tree. An x86-64 host can have both 32-bit and 64-bit variants of `libstdc++.so.6`; the name alone doesn't tell you what the 32-bit server sees. `RPATH` or `RUNPATH`, when present, are additional clues about which directories the loader may search.

## Find the version and the import that requires it

~~~sh
LC_ALL=C readelf -V --wide "$plugin" |
  sed -n '/Version needs section/,$p'

LC_ALL=C readelf --dyn-syms --wide "$plugin" |
  awk '$7 == "UND" && $8 ~ /@GLIBC_2\.17$/ {print $8}'
~~~

In the **version needs** section, read each `Name:` with its parent `File:`. The dynamic-symbol command then shows the undefined import: in the sample binary, `clock_gettime@GLIBC_2.17`. Replace the pattern with the version in your failure. `GLIBC_`, `GLIBCXX_` and `CXXABI_` are separate version families. A pass in one doesn't imply a pass in the others.

![readelf shows ELF32, the libc.so.6 GLIBC_2.17 requirement, and the undefined clock_gettime import.](../../../assets/metamod-linux-symbol-versions.webp)

*Actual GNU readelf output for the Linux i386 AMX Mod X 1.10.0.5490 core, shown in a log viewer. The output was filtered for the relevant imports and libraries; the plugin was not loaded on a game server.*

The bracketed number after a dynamic symbol's version describes an index in the ELF's version tables. It is not a second version requirement. See the [GNU readelf manual](https://sourceware.org/binutils/docs/binutils/readelf.html) for the header, dynamic section, and version commands.

## Compare against the target runtime, not your build machine

Copy the loader-selected libraries from the target environment to an inspection workspace, or run these commands inside that environment. Set `libc` to the actual **32-bit** library, not a similar file picked from the host:

~~~sh
libc=/path/to/target/i386/libc.so.6
LC_ALL=C readelf -h "$libc" | grep -E 'Class:|Machine:'
LC_ALL=C readelf --dyn-syms --wide "$libc" |
  awk '$7 != "UND" && $8 ~ /^clock_gettime@@?GLIBC_2\.17$/ {print $8}'
~~~

Here the provider must **define** the symbol and exact version that the plugin imports. An `@@` marks the provider's default version of that symbol; an explicit versioned import can also bind to the matching non-default version. No match is evidence to investigate the library, not a reason to edit the ELF symbol version or replace the server's libc.

If it is incompatible, rebuild against a toolchain/sysroot for the oldest runtime you support, or raise your documented runtime requirement. For release builds, compare imports by library and version in CI. The [ReAPI project's pinned check](https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/version/glibc_test.sh#L7-L26) is one example of a project-specific version budget. Its thresholds are not universal GoldSrc requirements.

Static inspection doesn't resolve the full dependency tree or exercise Metamod's interface. Finish with `meta list` and a behavior check on a private server matching the target runtime.
