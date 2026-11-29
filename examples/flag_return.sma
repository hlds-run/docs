#include <amxmodx>

public announce(id)
{
    if (!is_user_connected(id))
        return PLUGIN_HANDLED;

    return PLUGIN_CONTINUE;
}
