#include <amxmodx>

new g_enabled;

public plugin_init()
{
    g_enabled = register_cvar("feature_enabled", "1");
}

public feature_is_enabled()
{
    return get_pcvar_num(g_enabled);
}
