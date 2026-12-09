#include <amxmodx>

public stock const PluginName[] = "Arena status demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Build a namespaced command and mode labels at compile time.";

#define ARENA_PREFIX "arena_"
#define STATUS_SUFFIX "status"
#define STATUS_COMMAND ARENA_PREFIX + STATUS_SUFFIX

#define MODE_KEY_PREFIX "ARENA_MODE_"
#define MODE_ROW(%0) { ArenaMode_%0, MODE_KEY_PREFIX + #%0 }
#define SPELLING(%0) #%0

#define ARENA_SLOTS 8

enum ArenaMode
{
    ArenaMode_Casual,
    ArenaMode_Ranked
};

enum _:ModeRow
{
    ArenaMode:ModeId,
    ModeKey[24]
};

new const g_ModeRows[][ModeRow] =
{
    MODE_ROW(Casual),
    MODE_ROW(Ranked)
};

public plugin_init()
{
    register_srvcmd(STATUS_COMMAND, "print_arena_status");

    server_print("[arena] Run %s in the server console.", STATUS_COMMAND);
}

public print_arena_status()
{
    for (new row = 0; row < sizeof g_ModeRows; row++)
        server_print("%d -> %s", g_ModeRows[row][ModeId], g_ModeRows[row][ModeKey]);

    server_print("%s = %d", SPELLING(ARENA_SLOTS), ARENA_SLOTS);
}
