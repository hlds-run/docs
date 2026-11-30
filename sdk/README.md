# SDK snapshots

Each release directory contains verbatim upstream source at its original paths. Copyright and license notices apply to the vendored files. The site build reads local files.

One release per project is selected. AMX Mod X 1.9.0.5303 is the current stable upstream release; newer 1.10.0 builds are published upstream as prereleases and are not adopted automatically. Metamod 1.21.1-am is the selected AlliedModders distribution.

For an update, resolve the new upstream release tag to its full commit SHA. Review the source notices and license terms at that commit. Create a new version directory and update its manifest. From a clean checkout of the recorded repository, export each listed source and license file with `git show "<revision>:<path>"`, redirecting its bytes to the matching path in the snapshot. Check each file against that checkout before recording hashes.

For AMX Mod X run the following inside the new version directory:

```sh
shasum -a 256 plugins/include/*.inc public/licenses/*.txt > SHA256SUMS
shasum -a 256 -c SHA256SUMS
```

Commit the manifest, checksums, notices and sources together. Existing snapshots retain their original release and bytes.

Run `node scripts/amxx.mjs` at the repository root to emit the ordered JSON manifest on stdout. Run `node --test scripts/amxx.test.mjs` to check extraction. The AMX Mod X adapter reads all 66 includes in the manifest. It extracts functions, operators, macros, global declarations, enums, and enum members. It preserves upstream documentation and reports unsupported declarations with their file and line. The version include uses the bytes committed at the pinned revision. The parser displays expressions and alternative definitions as written upstream. Implicit enum values remain implicit.

Both `npm run build` and `npm run dev` regenerate the tracked reference Markdown. Commit changed pages, the generated ownership inventory, and reference redirects with changes to the extractor. An existing file at a new destination stops generation for review. Consecutive macro definitions with a source heading or shared prefix, enum members, and operator overloads appear on shared pages with links to their declaration lines. Redirects preserve member URLs published before this grouping.

Edit `metadata/symbols.yml` to enrich a symbol. Keys are full reference IDs without a trailing slash. Each entry accepts optional nonempty strings `description` (replaces the displayed upstream summary) and `example` (a Pawn .sma or Metamod .cpp filename in `examples/`). Omitted fields retain their upstream values. Correct a declaration by fixing the parser or adding a verified snapshot. Build twice to check that the generated diff is stable.

The Metamod snapshot records the AlliedModders variant. Verify its version against `VVERSION` in `metamod/vers_meta.h`. Apply the same update procedure and generate its checksum list with `shasum -a 256 GPL.txt metamod/*.h > SHA256SUMS`.

The Metamod extractor reads reviewed ranges containing C-linkage exports prefixed by `C_DLLEXPORT`. It supports void and integer returns and named simple or pointer parameters. Macro-generated names, callbacks and nested declarators in a selection fail with the header path and line. Run both adapter suites with `node --test scripts/*.test.mjs`.

Use `pawn` for AMXX examples and `cpp` or `c` for native examples in Markdown. Shiki builds static highlighted HTML. The project Pawn grammar covers common declaration keywords, calls, comments, numbers and strings with caret escapes. Unrecognized tokens retain their original text and the theme's standard foreground.
