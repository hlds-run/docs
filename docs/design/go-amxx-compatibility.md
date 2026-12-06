# Go to AMXX compatibility contract

Go Lab compiles a Go-language subset directly to a 32-bit AMX image in an AMXX container. It is not a port of the Go runtime. The compatibility target for the first stable release is **writing practical AMX Mod X plugins in the documented Go subset, without writing Pawn or changing the server**. Compatibility with arbitrary Go programs is a separate engineering target.

## What to verify

| Surface | Existing evidence | Next conformance gate |
| --- | --- | --- |
| Scalar state and control flow | Locals and package state, signed 32-bit arithmetic, branches, integer switches, bounded loops, non-recursive helpers, constant strings | Expand [the 32-bit Go differential checks](../../scripts/go-amxx-reference.mjs) with more overflow, evaluation order and rejection cases. |
| Fixed arrays | Local and package arrays, explicit or inferred lengths, keyed literals, assignment, equality, `len`/`cap`, and range by value | Include zero-sized values, mixed assignment targets, array parameters and array returns. Check that copying does not alias source storage. |
| Composite and dynamic values | Not a stable contract | Define in-memory representations and ownership for strings, structs, slices and pointers before adding syntax. Start with layouts that can cross the AMXX native boundary. |
| AMXX behavior | Two-map ReHLDS runs compare compiled binaries with equivalent Pawn plugins. Covers lifecycle, engine-created fake clients and selected core natives. | Add real client join, disconnect and slot reuse; verify private chat delivery is actually private. Pin versions for each supported server configuration. |
| Modules and wider Go ecosystem | Single source file; no general imports, standard library or Go scheduler | Define package resolution and what belongs in a Go-to-AMXX SDK. Treat goroutines, channels, interfaces and broad standard library support as separate runtime work, not parser features. |
| Browser/offline | Bytecode generation runs client-side and produces an inspectable download | Run browser smoke tests for the pinned examples and offline assets; unsupported features must fail with a position and never offer a stale binary. |

## Comparing behavior

The reference runner compiles selected Lab examples unchanged using the standard Go toolchain for Linux/386. It only supplies `ServerPrint` and an entry point for `PluginInit`. The output is compared with the same example running as AMXX on two maps, in addition to the existing Pawn control. This catches the case where both the backend and a handwritten Pawn test agree but disagree with Go.

1. Give each feature a positive test and a negative test for invalid or deliberately unsupported syntax.
2. Run pure language fixtures with both standard Go and the AMXX backend. Stub only the host boundary on the Go side; do not reimplement Go language behavior in the stub.
3. For AMXX integration, compile the equivalent Pawn control and run both plugins on the same pinned ReHLDS/AMXX combination. Compare observable outputs on two maps and include a real client where network behavior is the assertion.
4. Only mark a capability **verified on AMXX** once the server test passes. Parsing, a downloadable file and similar-looking opcodes are useful checks, not proof of runtime semantics.

Go defines `int` as either 32 or 64 bits depending on architecture. This target uses 32-bit Pawn cells; compare compatible Go fixtures against a 32-bit Go build, not a 64-bit default. Document any target-specific restrictions explicitly, especially the loop bounds, lack of a Go runtime and availability of AMXX natives.

References: [Go language specification](https://go.dev/ref/spec), [Go backend](../../src/lib/go-amxx-compiler.mjs), [compiler tests](../../scripts/go-amxx-compiler.test.mjs), [real server smoke test](../../scripts/go-amxx-hlds-smoke.sh), [real-client follow-up](https://github.com/hlds-run/docs/issues/355).
