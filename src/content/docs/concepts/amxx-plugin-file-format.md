---
title: What is inside a compiled .amxx plugin?
description: Inspect an AMX Mod X plugin you compiled yourself and distinguish the compressed wrapper, Pawn bytecode, name tables, and optional debug data.
---

A `.sma` file is the text you edit; a modern `.amxx` file is the container AMX Mod X loads. It is not a native Linux shared library, and it does not normally contain the original Pawn source. This lesson reads the compiled file without loading the plugin or starting GoldSrc.

## What is an AMX image?

An **AMX image** is the compiled binary payload inside the `.amxx` container. Here, *image* means a block of bytes laid out in a format the Pawn loader understands, not a picture. The payload has its own AMX header, bytecode, initial data, and tables of names such as public functions and native imports. A build can also carry debug information.

Think of the `.amxx` wrapper as the package and the AMX image as what the loader takes out of it. A wrapper can list more than one image; the loader selects one for its cell width and decompresses it. The resulting bytes are **not** a snapshot of a running plugin: the loader reserves working space for the heap and stack separately from the contents written to disk.

## Two headers, two jobs

The readings below refer to [AMX Mod X 1.10.0.5490](https://github.com/alliedmodders/amxmodx/tree/edfa842d75d261bce362d40642a8c9731f75529e), not to SourcePawn or all historical AMX formats.

| Part | What it tells you |
| --- | --- |
| [Outer AMXX header and entry table](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxxfile.h) | The wrapper version and available images. Each entry describes cell width, compressed length, decompressed image length, requested memory size, and the payload offset. |
| [Inner AMX header](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.h#L263-L281) | The AMX file-format version, required VM version, flags, and offsets for code, data, and symbol tables. |
| Code and initial data | The instructions the Pawn VM executes, plus initial contents such as globals and string literals. Heap and stack space are needed at runtime; they are not shipped as a dump of a running plugin. |
| Publics, natives, and other tables | Public names identify entry points the host can call. Native names identify functions the host must supply. The native implementation itself is not copied into the plugin. |
| Optional debug data | Can supply filenames, line mappings, and symbols. This helps diagnostics, but does not restore comments, macros, or the exact original source. |

The wrapper's numeric magic in this build is `0x414D5858`. The first four file bytes appear as `58 58 4d 41` in a hex dump because the integer is stored little-endian. The inner 16-bit magic in this fixture is `0xf1e0`. These values identify layers of the format; neither proves a plugin is compatible or safe to run. The [pinned loader](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxxfile.cpp) also has separate paths for legacy formats.

## Compile and inspect a small fixture

Save this as `artifact_map.sma` and compile it with the local compiler from [the first-plugin tutorial](../../tutorials/amxx-first-plugin/). You do not need to install or run the resulting file.

~~~pawn title="artifact_map.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Artifact Map", "1.0", "HLDS.run");
    server_print("[artifact-map] ready");
}
~~~

To check the first 24 bytes without running anything, run `od -An -tx1 -N24 artifact_map.amxx` in a Linux shell. The script below goes one layer further. Run it from the directory containing **your compiled fixture** with `python3 inspect_amxx.py`. It only accepts this lesson's small, single-image layout and bounds decompression; it is not a general-purpose plugin validator.

~~~python title="inspect_amxx.py"
import struct
import zlib

limit = 1 << 20
with open("artifact_map.amxx", "rb") as f:
    wrapper = f.read(limit + 1)

if not 24 <= len(wrapper) <= limit:
    raise SystemExit("Expected the small artifact_map.amxx fixture")
magic, version, count = struct.unpack_from("<IHB", wrapper)
cell, disk, image, memory, offset = struct.unpack_from("<B4I", wrapper, 7)
if (magic, version, count, cell) != (0x414D5858, 0x0300, 1, 4):
    raise SystemExit("This fixture expects one AMXX v0x0300 32-bit image")
if not (24 <= offset <= len(wrapper) - disk and 56 <= image <= limit):
    raise SystemExit("Invalid image bounds")

stream = zlib.decompressobj()
amx = stream.decompress(wrapper[offset:offset + disk], image + 1)
if len(amx) != image or not stream.eof:
    raise SystemExit("Unexpected decompressed image length")

size, amx_magic, file_version, vm_version, flags, record = struct.unpack_from("<IHBBHH", amx)
code, data, heap, stack, _, public, native, library = struct.unpack_from("<8I", amx, 12)
if amx_magic != 0xF1E0 or not (56 <= public <= native <= library <= code <= data <= size <= len(amx)):
    raise SystemExit("Unexpected AMX header")
if record != 8 or (native - public) % record or (library - native) % record:
    raise SystemExit("Unexpected function-table layout")

def names(start, stop):
    for pos in range(start, stop, record):
        name_offset = struct.unpack_from("<I", amx, pos + 4)[0]
        if not library <= name_offset < code:
            raise SystemExit("Unexpected name offset")
        end = amx.find(b"\0", name_offset, code)
        if end < 0:
            raise SystemExit("Unterminated name")
        yield amx[name_offset:end].decode("ascii")

print(f"AMXX: version 0x{version:04x}; {cell * 8}-bit cells")
print(f"{disk} bytes on disk -> {image} bytes uncompressed; {memory} bytes requested")
print(f"AMX: file version {file_version}, VM version {vm_version}, flags 0x{flags:04x}")
print(f"Code offset {code}; data offset {data}; heap start {heap}; stack top {stack}")
print("Public functions:", ", ".join(names(public, native)))
print("Imported natives:", ", ".join(names(native, library)))
~~~

![Terminal output from the compiled fixture: the wrapper has 32-bit cells, and the inner image lists plugin_init as a public plus register_plugin and server_print as native imports.](../../../assets/amxx-artifact-map-inspection.webp)

*Actual output from the pinned AMX Mod X compiler and the read-only Python inspection. No game server or compiled plugin was run. Sizes may differ if your build or debug settings differ.*

Notice that `plugin_init` and `server_print` are both names in the file but live in **different tables**. That is why the host can find your callback by name while your plugin can call `server_print` without carrying its implementation. Also compare the three sizes in the screenshot: bytes stored on disk, bytes in the decoded image (which here includes debug data), and memory requested by the loader are different quantities.

Next: [read the instructions the Pawn VM executes](../../guides/amxx-read-pawn-vm-opcodes/), [see what compiler directives do before or during code generation](../amxx-pawn-compiler-directives/), or [try Lysis on a plugin you compiled yourself](../../guides/amxx-decompile-with-lysis/).
