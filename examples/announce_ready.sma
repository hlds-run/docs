#include <amxmodx>

public stock const PluginName[] = "Ready announcement";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Confirm readiness when a player uses the chat command.";

public plugin_init()
{
    register_clcmd("say /ready", "announce_ready");
}

public announce_ready(id)
{
    client_print(id, print_chat, "You are ready.");
    return PLUGIN_HANDLED;
}
