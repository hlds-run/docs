#include <amxmodx>

public plugin_init()
{
    register_plugin("Ready announcement", "1.0", "HLDS.run");
    register_clcmd("say /ready", "announce_ready");
}

public announce_ready(id)
{
    client_print(id, print_chat, "You are ready.");
    return PLUGIN_HANDLED;
}
