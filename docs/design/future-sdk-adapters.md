# ReAPI, ReHLDS and ReGameDLL_CS reference adapters

These candidates extend the [versioned API record contract](api-records.md) after the initial AMX Mod X and Metamod reference. Start each adapter with one shipped release and a few declarations that a reviewer can compare to the original files.

## Candidate source snapshots

| SDK namespace | Candidate release and entry point | License evidence at the pinned revision |
| --- | --- | --- |
| `reapi` | [5.29.0.358](https://github.com/rehlds/ReAPI/releases/tag/5.29.0.358), [reapi.inc](https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/extra/amxmodx/scripting/include/reapi.inc) | [Repository GPL 3.0 text](https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/LICENSE). Inspect each included file before vendoring. |
| `rehlds` | [3.15.0.896](https://github.com/rehlds/ReHLDS/releases/tag/3.15.0.896), [rehlds_api.h](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/public/rehlds/rehlds_api.h) | [MIT repository license](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/LICENSE). The candidate header carries a GPL-2.0-or-later notice and a Half-Life linking exception. |
| `regamedll` | [5.30.0.814](https://github.com/rehlds/ReGameDLL_CS/releases/tag/5.30.0.814), [regamedll_api.h](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/public/regamedll/regamedll_api.h) | [MIT repository license](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/LICENSE). The candidate header carries a GPL-2.0-or-later notice and a Half-Life linking exception. |

Record the release, full commit, original paths, hashes and per-file notices in each snapshot. Resolve any conflicting notices before distributing the affected files. Start with public include files from their owning repositories. Record compatibility with server or module versions separately from the SDK release. For example, the ReHLDS header advertises API 3.15 and the ReGameDLL_CS header advertises API 5.30.

## Extraction and routing

Use the common `reference/<sdk>/<release>/<original-file>/<symbol>/` pattern and the same SDK, version and path keys for source viewing. Add scope to the documented identity contract before publishing C++ members. Preserve class qualifiers and overload parameter types when deriving IDs. An adapter must stop on unresolved collisions before generating any pages.

- **ReAPI** uses Pawn natives, tagged returns and parameters, constants, and callback contracts. Extend the AMXX adapter with fixtures for tags, defaults and the upstream include layout. Start with `RegisterHookChain` and a few top-level natives. Link the documented engine and game DLL requirements without flattening conditional declarations.
- **ReHLDS** exposes C++ interfaces and hook-chain type aliases. Start with simple public interface declarations and preserve namespaces, owning classes, qualifiers and source lines. Treat template-based callbacks as aliases with their original syntax. Emit diagnostics for declarations outside the supported subset.
- **ReGameDLL_CS** uses C++ interfaces and class-specific hook chains. Reuse the verified C++ extraction rules after ReHLDS. Check engine-wide and Counter-Strike game DLL types separately and attach examples only after matching the corresponding header and build.

Give each adapter fixtures from its pinned SDK, a deterministic record test, a built reference page with provenance, and a verified search and source link. Keep editorial descriptions and examples outside generated output.

## Proposed order after the MVP

1. **ReAPI** serves readers already writing AMX Mod X plugins. Its public Pawn includes provide useful initial coverage with less parser work.
2. **ReHLDS** gives native plugin authors an engine-level reference and establishes shared C++ interface and alias extraction.
3. **ReGameDLL_CS** targets Counter-Strike-specific native plugin work. Implement it once the shared C++ rules are available.

This order assumes the existing AMX Mod X audience is the first group to serve. Revisit the order using topic requests, downstream plugins and contributor capacity before expanding coverage. Track each implementation separately so snapshot, extraction and publication can be reviewed for one SDK at a time.
