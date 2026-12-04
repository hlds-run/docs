# SDK snapshots

Each SDK has one pinned snapshot declared by `sdk/<sdk>/<version>/manifest.json`.
The SDK overview documents its version and provenance. Reference and source URLs
use the SDK name and source filename stem.

## Add or update a release

1. Choose an upstream release and resolve its tag to a full commit SHA. Review
   the public developer interfaces, file-level notices, and redistribution terms.
2. Add the upstream repository at `sdk/<sdk>/<version>/upstream` and stage the
   exact commit. Fetch just that commit when updating the checkout.

   ```sh
   git submodule add --depth 1 <repository>.git sdk/<sdk>/<version>/upstream
   git -C sdk/<sdk>/<version>/upstream fetch --depth 1 origin <commit-sha>
   git -C sdk/<sdk>/<version>/upstream checkout --detach <commit-sha>
   git add .gitmodules sdk/<sdk>/<version>/upstream
   ```

3. Add a manifest with the SDK ID, version, title, upstream GitHub repository
   URL, full `revision`, license summary, and `notices` paths. Set `language`
   to `pawn` or `cpp` and `parser` to `pawn`, `cpp`, `metamod`, or `hlsdk`. Use
   `files` for explicitly selected files and `globs` for public include
   directories. Both fields can be combined. Paths are relative to the upstream
   root. Set `catalog: true` to generate a catalog page for each file.
   Use `category: "third-party"` for AMX Mod X extensions, and
   `status: "prerelease"` for an upstream prerelease. Optionally list C++
   build flags in `internalDefines` to omit the upstream's internal branches.
   A Pawn manifest can declare reviewed, conditional alternatives by file and
   symbol name in `alternatives`.
4. Run `node --test scripts/*.test.mjs` and `npm run build`. Resolve extraction
   diagnostics against the pinned source. Review and commit the generated
   Markdown and `scripts/generated-pages.json` along with the snapshot.
   During version retirement, update affected editorial IDs and preserve
   published addresses with explicit redirects.

### Vendored files

For an SDK without a Git checkout, set `storage: "vendored"`, explain
`vendorReason`, and give the original `sourceArchive` URL. Record the full
upstream commit as `revision` when available. Add a `checksums` mapping from every selected source and notice path to its SHA-256 digest.
Keep verbatim files in `sdk/<sdk>/<version>/vendored`. Generation verifies
the recorded digests. For sources that only exist outside Git, confirm their
provenance at import time using the upstream release record and associated
artifact. Git-backed inputs are checked against both the gitlink and the
checked-out commit, and selected files must match that commit.

When only some public files are generated upstream, keep the gitlink and add a
`fallback` object with a `reason`, official release `asset` URL and a
`checksums` map for those files. ReAPI uses this mechanism for
`addons/amxmodx/scripting/include/reapi_version.inc`, extracted verbatim
from the official release archive. The reference links that include to the
archive and opens its exact lines in the Source Viewer. Git-backed inputs link
to individual files at the pinned commit.

### Mirror recovery

A shallow fetch of each pinned snapshot is sufficient for a normal build.
If an upstream becomes unavailable, use a trusted read-only Git mirror that
retains the original pinned commits. Confirm the full SHA and use a local Git
`url.<mirror>.insteadOf` rule or override the submodule URL after initialization.
Run `git submodule update --init --depth 1` with that configuration. Retain the
canonical upstream URL in the manifest for attribution. Preserve checksummed
release files and their notices when mirroring release assets.

## Published coverage

| SDK | Source selection |
| --- | --- |
| AMX Mod X 1.10.0.5490 | All public Pawn includes from the requested prerelease |
| Valve Half-Life SDK 2024-10-02 | Server callback tables, entity and global types from the pinned Valve snapshot |
| Metamod 1.21.1-am | AlliedModders plugin lifecycle, hook APIs, utility and metadata headers |
| ReAPI 5.29.0.358 | Public Pawn includes and the generated release version include |
| ReHLDS 3.15.0.896 | Engine API, interface and hook-chain headers, message management, and flight recorder |
| ReGameDLL_CS 5.30.0.814 | Game DLL API, hook chains, constants, and public entity wrapper headers |
| AmxxEasyHttp 1.5.0 | Public HTTP and JSON Pawn includes |
| Half-Life WeaponMod 2025-10-05 | Three public Pawn includes from the pinned tmp64 fork: API, compatibility aliases, and constants |

The WeaponMod version is a snapshot date, not a tagged module release. The fork
credits KORD_12.7 and the AGHL.RU Dev Team. The three selected includes retain
their GPL-2.0-or-later notices and Half-Life linking exception.

The Pawn adapter extracts natives, forwards, stocks, globals, macros and enum
members from the pinned include files. It preserves expressions as written.
The Metamod adapter extracts C-linkage entry points and reuses the C++ adapter
for typedefs, hook tables, macros, and SDK helpers. In the platform header,
it selects the public calling-convention and export macros. Valve HLSDK types
are external dependencies.
The C++ adapter uses a build-time syntax tree to extract public declarations
from the selected API headers. It preserves class and namespace scope and
derives overload IDs from parameter types and qualifiers. It skips forward
declarations, private and protected members, and internal SDK build branches.
It reports unsupported syntax with the original file and line. The adapter
does not preprocess headers, evaluate macros or follow transitive includes.

The reference publishes upstream notices. ReHLDS and ReGameDLL_CS publish MIT
repository notices and retain the GPL notices and Half-Life exception appearing
in the redistributed headers. Source Viewer exposes the original file text.

## Editorial content

Use full reference IDs from generated routes as keys in
`metadata/symbols.yml` or `metadata/more-examples.yml`.
A record accepts `description` and `example`. Put `.sma` or `.cpp` example
files in `examples/`, using `.sma` for Pawn and `.cpp` for native SDKs.
Build twice to verify deterministic output when changing an adapter.

The HLSDK adapter handles the conditional save/restore declaration in Valve's
engine interface header while preserving the original signatures, line numbers
and file notices. The snapshot date identifies the pinned commit. The source
viewer publishes the selected headers under the original Valve SDK license.
