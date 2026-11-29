# Versioned API records

A snapshot manifest identifies an SDK (`amxx` or `metamod`), release version, repository, immutable Git commit and license. Each record references one manifest by SDK and version. Locations use the case-sensitive repository-relative POSIX path and a one-based line number.

The following JSON illustrates the first schema version using the [AMX Mod X 1.9.0.5303 declaration](https://github.com/alliedmodders/amxmodx/blob/b88b763a63bc7165f48e326c226eb05f9db0e54a/plugins/include/amxmodx.inc#L411).

```json
{
  "schemaVersion": 1,
  "sdk": "amxx",
  "version": "1.9.0.5303",
  "kind": "native",
  "name": "client_print",
  "signature": "native client_print(index, type, const message[], any:...);",
  "location": {"path": "plugins/include/amxmodx.inc", "line": 411},
  "documentation": "Sends a message to the client.",
  "params": [
    {"name": "index", "description": "Client index, use 0 to display to all clients"},
    {"name": "type", "description": "Message type, see print_* destination constants in amxconst.inc"},
    {"name": "message", "description": "Formatting rules"},
    {"name": "...", "description": "Variable number of formatting parameters"}
  ],
  "returns": "Number of printed characters",
  "deprecation": null
}
```

The keys shown above are required. AMX Mod X records may carry `notes` with upstream note, error, and extra text and `noReturn` when upstream explicitly declares no return value. The signature reproduces the declaration, including internal whitespace and excluding function bodies. Pawn's declaration keyword determines the kind (`native`, `stock`, or `forward`). Other pinned Pawn declarations use `macro`, `constant`, or `enum`. A `public` function keeps its own kind. Each extractor documents its supported kinds. Documentation holds the upstream summary. Parameter names follow declaration order. Absent descriptions, summaries, return documentation and deprecation notices use null. An empty parameter list uses an empty array.

## Identity and routing

Use `reference/<sdk>/<version>/<source-path>/<name>/` relative to the configured site base. Encode each path component separately. The path without the trailing slash is the editorial lookup ID. Preserve the source extension and reject empty segments, absolute paths, dot segments and backslashes. File moves and SDK version changes create new IDs. Line changes preserve IDs.

For an adapter supporting overloads, append a hyphen and the full lowercase SHA-256 of the canonical parameter-type sequence to every overloadable name, including the first overload. The adapter must specify and test its type serialization and relevant qualifiers before enabling overloads. Reject duplicate IDs or routes that collide after case folding before writing any files.

## Validation and ownership

Reject unknown schema versions, unknown fields, invalid types, unresolved snapshot paths and lines outside the source. Report the input file, line or record ID and reason. Skip unsupported source syntax with a diagnostic. Invalid normalized records fail generation before output changes.

Keep generated reference Markdown under `src/content/docs/reference/<sdk>/<version>/`. Track generated relative paths in an ownership manifest. Before cleanup validate every path against the output root, reject symlinks and refuse to overwrite untracked files. Remove only obsolete files listed in the previous successful manifest. Replace the manifest after successful generation.

Contributors maintain guides under `src/content/docs/guides/`, editorial descriptions under `metadata/` and code samples under `examples/`. Join editorial data by exact ID during rendering. An editorial description may replace the displayed summary. Signatures, kinds, version and provenance always come from the snapshot. Reject unknown IDs and attempts to override these fields.
