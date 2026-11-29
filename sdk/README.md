# SDK snapshots

Each release directory contains verbatim upstream source at its original paths. Copyright and license notices apply to the vendored files. The site build reads local files.

For an update, resolve the new upstream release tag to its full commit SHA. Review the source notices and license terms at that commit. Create a new version directory and update its manifest. From a clean checkout of the recorded repository, export each listed source and license file with `git show "<revision>:<path>"`, redirecting its bytes to the matching path in the snapshot. Check each file against that checkout before recording hashes.

For AMX Mod X run the following inside the new version directory:

```sh
shasum -a 256 plugins/include/*.inc public/licenses/*.txt > SHA256SUMS
shasum -a 256 -c SHA256SUMS
```

Commit the manifest, checksums, notices and sources together. Existing snapshots retain their original release and bytes.

Run `node scripts/amxx.mjs` at the repository root to emit the ordered JSON manifest on stdout. Run `node --test scripts/amxx.test.mjs` to check extraction. The AMX Mod X adapter reads all five includes in the manifest. It extracts functions, macros, const declarations, and named enumerations and their members. It preserves upstream documentation and reports unsupported declarations with their file and line. The version include uses the bytes committed at the pinned revision. The parser does not evaluate macro expressions or implicit enum values.

Both `npm run build` and `npm run dev` regenerate the tracked reference Markdown. Commit changed pages and the generated ownership inventory with changes to the extractor. An existing file at a new destination stops generation for review.

Edit `metadata/symbols.yml` to enrich a symbol. Keys are full reference IDs without a trailing slash. Each entry accepts optional nonempty strings `description` (replaces the displayed upstream summary) and `example` (a Pawn .sma or Metamod .cpp filename in `examples/`). Omitted fields retain their upstream values. Correct a declaration by fixing the parser or adding a verified snapshot. Build twice to check that the generated diff is stable.

The Metamod snapshot records the AlliedModders variant. Verify its version against `VVERSION` in `metamod/vers_meta.h`. Apply the same update procedure and generate its checksum list with `shasum -a 256 GPL.txt metamod/*.h > SHA256SUMS`.

The Metamod extractor reads reviewed ranges containing C-linkage exports prefixed by `C_DLLEXPORT`. It supports void and integer returns and named simple or pointer parameters. Macro-generated names, callbacks and nested declarators in a selection fail with the header path and line. Run both adapter suites with `node --test scripts/*.test.mjs`.

Use `pawn` for AMXX examples and `cpp` or `c` for native examples in Markdown. Shiki builds static highlighted HTML. The project Pawn grammar covers common declaration keywords, calls, comments, numbers and strings with caret escapes. Unrecognized tokens retain their original text and the theme's standard foreground.
