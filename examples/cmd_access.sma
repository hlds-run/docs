#include <amxmodx>

public cmd_slay(id, level, cid)
{
    if (!cmd_access(id, level, cid, 2))
        return PLUGIN_HANDLED;

    return PLUGIN_HANDLED;
}
