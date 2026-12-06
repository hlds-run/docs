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
   scalar group shapes. It deliberately refuses defaulted, ambiguous,
   variadic, buffer/ref and tagged-handle shapes instead of treating them as int.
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

The catalog and descriptor generation are implemented now. The Go Lab compiler
still uses its hand-authored runtime registry until it can consume generated
descriptors and the first end-to-end fixture is green. Don't advertise
coverage based on extracting a declaration.
