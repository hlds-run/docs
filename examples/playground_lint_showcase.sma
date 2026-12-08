#include <amxmodx>
#pragma semicolon 1

// Lint-only demonstrations: the exported examples below are never registered
// as commands, callbacks or timers. Only this empty entry point runs on load.
public plugin_init() {}

// Broken calls are in unregistered examples, not gameplay code.
public lint_demo_callbacks() {
    // The target name is misspelled. Check the string against the declaration.
    set_task(1.0, "RoundTimre");

    // Command handlers receive at most three arguments.
    register_clcmd("say /lint_demo", "lint_demo_too_many_args");
}

public lint_demo_too_many_args(id, level, cid, extra) {
    return id + level + cid + extra;
}

public lint_demo_text() {
    new digest[34];
    md5("input", digest); // Prefer hash_string with a stated algorithm.

    new message[64];
    format(message, 63, "%d of %d", 3); // Supply one value per placeholder.
    fmt("Temperature: %d", "warm"); // Match the operand to the specifier.
}

public lint_demo_handles() {
    new Array:items = ArrayCreate(1, 16);
    ArrayGetCell(items, 0); // Reserved capacity is not a populated array.
    ArrayDestroy(items);
    ArraySize(items); // A destroyed handle is no longer usable.

    new Trie:table = TrieCreate();
    TrieDestroy(table);
    TrieGetSize(table); // Check the handle lifetime before reading.

    new DataPack:pack = CreateDataPack();
    DestroyDataPack(pack);
    GetPackPosition(pack); // Read while the pack is still alive.

    // These calls are intentionally wrong and this function is never run.
    ArrayCreate(); // Keep the handle so you can release it.
    ArrayCreate(0); // Each array element needs at least one cell.
}
