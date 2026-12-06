# Generate Go bindings for the AMX Mod X SDK

Reuse the API reference parser and the pinned SDK checkout. Don't copy native
prototypes into the Go Lab compiler. `scripts/go-amxx-api.mjs` walks the
installed AMXX include files and adds ABI shape without changing the existing
reference records: return tag, aliases, parameter tags, const, references,
dimensions, defaults and variadics. It also retains the source file and line.
Its unit tests compare the inventory against an independent declaration census.

```sh
node scripts/go-amxx-api.mjs --summary
node scripts/go-amxx-api.mjs sdk/amxx/1.10.0.5490 > /tmp/amxx-api.json
node scripts/go-amxx-api.mjs sdk/amxx/1.10.0.5490 --bindings=path/to/reviewed-profile.json
node --test scripts/go-amxx-api.test.mjs
```

The pinned 1.10.0.5490 snapshot contains 1,270 native declarations and 78
forwards. 431 native declarations have a scalar shape that can be handled by
one generic bridge, some with defaults that still need separate rules. These
are **candidates**, not 431 working Go bindings.

## From declaration to executable binding

1. **Extract from the SDK.** Report ambiguous syntax, collisions and conditional
   variants rather than silently dropping them. Use kind, include and Pawn name
   for stable IDs. Introduce release-specific variant IDs and explicit Go names
   when a collision warrants it.
2. **Attach semantic policies by family.** Untagged results are raw cells.
   Specify output/in-out direction, buffer length and units, float and handle
   representations, default constants, or return codes where relevant.
   A forward needs a declared dispatch/return policy and, for callbacks with
   borrowed memory, a lifetime. A function registered by name (e.g. task,
   event or message handler) has a different contract from a built-in forward.
3. **Generate descriptors, not handwritten wrappers.** Select ABI families in
   policy groups keyed by stable declaration IDs and expected fixture. A
   generic native emitter can push operands in Pawn's order after evaluating
   them in Go order; a generic forward emitter uses the pinned parameters and
   return policy. The initial prototype generates descriptors for reviewed
   scalar group shapes. It deliberately refuses ambiguous,
   variadic, buffer/ref and tagged-handle shapes instead of treating them as int.
   A profile may require explicit arguments for defaulted functions such as
   `clamp`; that never substitutes a Pawn default into Go.
4. **Generate type surface, reference and coverage from the same registry.**
   Keep distinct states for inventoried, emitted and runtime-verified. A profile
   fixture name is only a requirement, not evidence that it passed. Admit a
   binding to verified coverage only when an AMXX/ReHLDS test exercised it and
   checked its observable result against the Pawn control; use real clients
   where an ABI feature depends on the network.
5. **Account for the remaining surface.** Macros, constants/enums and stocks
   are not native imports. Generate constants and spec-checked stock
   translations separately, or link a Pawn-compiled compatibility library
   once the loader supports it. ReAPI and external modules have separate
   versioned denominators. Full Go-language support is independently tracked.

Go Lab consumes the generated table for the initial scalar cohort:
`Clamp`, `IsLinuxServer`, `IsDedicatedServer`, `PluginInit` and `PluginCfg`.
The maintained policy file specifies exceptions and the smoke fixture. CI fails
if the checked-in table is stale:

```sh
node scripts/go-amxx-write-bindings.mjs
node scripts/go-amxx-write-bindings.mjs --check
```

Hand-authored bindings for APIs with more complex contracts remain in place.
The generated cohort is exercised in the same game-server smoke test as Pawn.

### Read-only string inputs

A reviewed group can opt into `adapter: "cstring-in"` for non-variadic
natives with one or more untagged `const name[]` arguments, optionally
interleaved with integer or bool cells, and a scalar result. A policy must
explicitly require supplying every argument when Pawn defaults exist: for
`Equal(a, b, 0)`, the caller supplies the length; the generator does not
evaluate Pawn expressions. Shape alone cannot prove read-only behavior or
lifetime. Review the pinned native implementation before adopting a symbol.
For instance, `contain` reads unpacked cells directly and `containi` reads
synchronous copies using `get_amxstring`.

The emitter supplies a NUL-terminated unpacked Pawn address (read-only
literal data, a local Go Lab string frame, or a temporary holding a helper
result). It never passes a Go/JS pointer, an output buffer, or an address
that the native may store for later. Arguments are evaluated in source order
and pushed in reverse order for the Pawn ABI. The ReHLDS smoke test compares
single and mixed string input calls against Pawn before and after reload.

### Writable string results

The `cstring-out` group has a different contract from `cstring-in`. A
reviewed declaration has zero or more untagged value cells or read-only
strings, then an unsized writable buffer and a scalar byte limit. The group must document that the
native returns bytes written, excluding the terminator. The compiler
supplies a zero-initialized buffer and limit itself; Go callers receive a
callback-local string, not an address. The initial group migrates the
existing `GetMapName` and `GetUserName` wrappers, preserving their public names.
The same adapter also covers `GetModName`, `GetCvarString`, `GetLocalInfo`
and `GetUserInfo`. Self-assignment such as `key = GetCvarString(key)` uses
a separate scratch buffer so the old key remains intact until the call returns.
The comparators exercise the getters before and after reloading the map.

### Standard lifecycle callbacks

No-argument precache and shutdown callbacks and the one-cell join callback
are read from the pinned SDK declarations. Existing Go names are preserved;
the join callback still supplies the named player argument to `ClientPrint`.

AMXX invokes `client_disconnected` with four arguments. The Lab's existing
`ClientDisconnected(player int)` API intentionally exposes only the first.
The reviewed `scalar-prefix` policy validates that scalar prefix against the
headers and records the full Pawn arity without advertising support for the
remaining fields. No text pointers are read. Pawn's return instruction
cleans up the full caller frame based on the actual argument byte count.

### Read-only text in engine callbacks

`cstring-forward` exposes reviewed `FP_STRING` callback values as Go
strings, alongside scalar slots and flags. AMXX allocates a temporary that
holds exactly the input and terminator; Go Lab copies up to 63 bytes with
Pawn's bounded `copy` native, records the copied length, and never reads a
Go-sized frame from that borrowed address. It doesn't write the source,
expose writable reason buffers, or override result-valued engine callbacks.

### Track generator admissions

Use the pinned SDK and the checked-in policy to see what the generator
can lower, and which declaration shapes remain outside the policy:

    node scripts/go-amxx-api.mjs --coverage --bindings=metadata/go-amxx-scalar-policy.json

The JSON separates native and forward declaration totals from those in the
generated policy. Each admitted row includes the Go name, adapter, and
fixture ID; other rows are grouped by shape so the next adapter can address
a whole family. This report does not count existing handwritten wrappers,
claim passing server checks, or measure support for the Go language.


For the next implementation batch, use:

    node scripts/go-amxx-api.mjs --backlog --bindings=metadata/go-amxx-scalar-policy.json

The backlog groups each unadmitted declaration by an existing **full** adapter
it could match, or by the traits still needing a new adapter or manual review.
It uses the same eligibility code as generation and includes the include path,
line, and signature for review. A match does **not** make a binding callable:
review module requirements, dispatch result, side effects, ownership, and
written-length contracts in the pinned implementation, then add a smoke
fixture and an explicit policy group. Prefix-only callbacks are never proposed
automatically because picking a prefix silently would drop parameters.

### Next ABI: Pawn Float cells

The first target is transport: generated, opt-in natives with scalar Pawn
`Float:` cells map to Go `float32`. Float locals and arguments use the same
four-byte storage as int cells but must be tracked by type; int opcodes must
never operate on their encodings. By-reference, arrays, variadics, custom
tags and forwards stay outside this adapter. Defaults require explicit Go
arguments. The first cohort also accepts reviewed read-only C strings (for example ConVar names).

Use values from `GetGameTime`, `GetCvarFloat` or `FloatStr` in typed locals,
pass them to another reviewed native, or format them with `%f`. The server
fixture tests exactly representable fractions on both sides of zero against Pawn. Untyped
fractional literal short declarations cannot silently infer `float32` (Go
would infer `float64`). Do not round arbitrary decimal constants via binary64
then binary32 without proving that the rounding matches Go. A transport-first
slice can reject literals and arithmetic rather than implement them incorrectly.

Keep arithmetic and comparisons in a subsequent slice. Pawn's
`floatcmp` returns -1 for NaN, rather than representing an unordered
comparison. It therefore cannot implement Go relational comparisons directly.
Verification must cover signed zero, finite extremes, infinities and NaN;
avoid using `floatround` as a stand-in for Go conversions or `floatabs` as
a stand-in for an absolute-value function with different signed-zero semantics.
