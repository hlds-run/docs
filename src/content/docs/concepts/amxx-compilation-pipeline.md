---
title: What AMX Mod X compilation produces
description: Follow Pawn source through preprocessing, bytecode, the AMXX container, and the server loader.
---

**Compiling** turns the Pawn program you can read into instructions the AMX virtual machine can execute. A `.sma` is the main source file. A `.amxx` is the compiled AMX Mod X plugin. Renaming one does not make the other: the compiler has to understand the source and produce a different representation. For the first practical run, use [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/).

The [AMX image](../amxx-plugin-file-format/#what-is-an-amx-image) is the binary payload the compiler puts **inside** that `.amxx` file: bytecode, initial data, and loader tables. It is not the whole container and not a screenshot.

~~~mermaid
---
config:
  htmlLabels: false
  flowchart:
    nodeSpacing: 22
    rankSpacing: 24
    wrappingWidth: 260
---
flowchart TD
    accTitle: AMX Mod X compilation pipeline
    accDescr: The compiler reads one main SMA and its includes, produces the binary payload, and packages it in an AMXX file. The server loads it into the AMX virtual machine.
    A["Main .sma file"] --> C["Preprocess and check Pawn"]
    B["Included .inc files"] --> C
    C --> D["AMX image: bytecode and data"]
    D --> E["Compress and add the AMXX header"]
    E --> F["Output: .amxx file"]
    F --> G["Server loads it into the AMX VM"]
~~~

## Which files go into one plugin?

A compilation starts with a main source file; the compiler reads the files it brings in via `#include`. An include can provide declarations, constants, macros, or actual Pawn code. For example, put these files next to each other in your scripting directory:

**`lesson.sma`**

~~~pawn
#include <amxmodx>
#include "lesson_message.inc"

public stock const PluginName[] = "Included message demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-compilation-pipeline/";
public stock const PluginDescription[] = "Call a Pawn helper imported from a separate include.";

public plugin_init()
{
    PrintLessonMessage();
}
~~~

**`lesson_message.inc`**

~~~pawn
stock PrintLessonMessage()
{
    server_print("The compiled plugin is running.");
}
~~~

Compile **`lesson.sma`**, not both files separately. The include supplies the helper to that build; the result is one `lesson.amxx`. [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) is called by AMX Mod X, and the helper uses [`server_print`](../../reference/amxx/amxmodx/server_print/). An unrelated `other.sma` sitting beside it is not included automatically. If those are two independent plugins, compile each main file and expect two outputs. A [batch compiler](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/compile.sh) can do both jobs, but does not merge them.

Includes are build inputs, not a zip of source files bundled into the output. Native functions are different from Pawn helpers: an include declares a function such as `server_print`, while AMX Mod X supplies its implementation at runtime. Third-party native modules, config files, sounds and models still need to be installed separately as required by the plugin.

## What the compiler and the loader do

1. **Preprocess the text.** Pawn handles includes, macros, and conditional compilation. The pinned compiler source shows [include resolution](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L222-L295) and [line preprocessing](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L1782-L1825).
2. **Check and translate the program.** The compiler resolves names and checks the language rules while it [parses and assembles the AMX image](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L647-L747). The result contains VM instructions, initial data, public function entries, native references, and potentially debug information. It is not a standalone Windows or Linux executable.
3. **Package the image.** In AMX Mod X 1.10.0.5490, [`amxxpc` compresses the AMX image with zlib](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/amxxpc/amxxpc.cpp#L201-L255) and [puts it behind an AMXX header and section entry](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/amxxpc/amxxpc.cpp#L148-L175). The entry records the cell size, compressed size, uncompressed image size, memory size and offset. A cell is the VM's basic storage unit; a cell size of four bytes is not a label for your operating system's bitness.
4. **Load on the server.** The [plugin manager loads the section](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L538-L554) using a [reader that decompresses it](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxxfile.cpp#L333-L358). The Pawn VM runs the compiled instructions, not your original text. For how a server call reaches those instructions, see [Follow a GoldSrc server call into Pawn](../goldsrc-call-path-into-pawn/).

:::note[Advanced: three sizes can all be correct]
Compiled with 1.10.0.5490, the two-file example produced an 883-byte `lesson.amxx`. In that run the container had a 24-byte header and section entry plus 859 compressed bytes. The entry reported a 1,807-byte uncompressed image and a 17,072-byte memory requirement, which includes reserved space such as the stack and heap. These are measurements of one build; different options or compiler versions can change them. They are not three different copies of your source.
:::

## Know which stage failed

| What you see | Where to investigate |
| --- | --- |
| Cannot read an include; unknown name; broken syntax | Build stage. Start at the first compiler error and check the file, line, and include path. |
| The new binary will not load; a native is missing | Server load stage. Verify the server's AMX Mod X version, installed modules and required companion plugins. |
| The plugin loads but behaves incorrectly or logs a runtime error | Execution stage. Reproduce the behavior on a test server; the compiler cannot prove that the logic works. |

A successful build does not install or run the plugin. A failed build also is not proof that there is no binary on disk: a previous successful build may have left one there. Check the command result before deploying.

## Inspect the result

- [Read the headers and name tables inside a compiled .amxx file](../amxx-plugin-file-format/).
- [Follow the Pawn VM assembly generated from a small function](../../guides/amxx-read-pawn-vm-opcodes/).
- [Distinguish preprocessing, compiler settings, and `#emit`](../amxx-pawn-compiler-directives/).
- [Compare what Lysis recovers from your own builds](../../guides/amxx-decompile-with-lysis/).
