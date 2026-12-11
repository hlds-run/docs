#include <amxmodx>
#include <cellarray>

public stock const PluginName[] = "Map list array";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/reference/amxx/cellarray/";
public stock const PluginDescription[] = "Append, read, and release a dynamic list of map names.";

public plugin_init()
{
    // One element holds a full map name, including its terminator.
    new Array:maps = ArrayCreate(32);
    ArrayPushString(maps, "de_dust2");
    ArrayPushString(maps, "de_inferno");

    new name[32];
    new count = ArraySize(maps);
    for (new index = 0; index < count; index++)
    {
        ArrayGetString(maps, index, name, charsmax(name));
        server_print("Rotation %d: %s", index + 1, name);
    }

    ArrayDestroy(maps);
}
