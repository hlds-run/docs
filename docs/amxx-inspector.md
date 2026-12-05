# AMXX Inspector

The inspector reads stock 32-bit AMX Mod X bytecode without executing it. The exact instruction listing and the approximate Pawn reconstruction are independent views. An unsupported routine stays annotated bytecode; it is not guessed back into source.

Use the bundled timer demo plus a second stock AMXX build to verify disassembly, symbol jumps, debug location annotations, and the recovered Pawn fallback. Check both desktop and narrow mobile widths.

## Rebuilding recovered Pawn

The native table stores imported names, not Pawn signatures, tags, or include paths. The Inspector knows a limited set of AMX Mod X, Cstrike, and Fun calls and can add their SDK headers. For an unknown name, it emits a zero-argument declaration only when the observed direct calls have that verified form. Rebuilding does not remove the runtime dependency on the module or plugin that supplies the native.

If a call has unknown argument types, the listing shows any verified raw cells in call order. A cell might be an integer, a Float bit pattern, or an address; it is not a Pawn literal or signature. For these cases, find the actual include or declaration and reconstruct the call using the assembly before removing the compile guard. Public exports identify entry points, not the source of their forward declarations.

Run `node --test scripts/amxx-inspector-rebuild.test.mjs` to check the stock timer, Cstrike/Fun calls, and external-natives with and without arguments against the bundled AMX Mod X compiler.
