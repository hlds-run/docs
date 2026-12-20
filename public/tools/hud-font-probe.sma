#include <amxmodx>

public stock const PluginName[] = "HUD Font Probe";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tools/cs16-hud-generator/";
public stock const PluginDescription[] = "Compares glyph widths and text layout in HUD and DHUD messages.";

public plugin_init()
{
    register_clcmd("say /hudfont", "ProbeHud");
    register_clcmd("say /dhudfont", "ProbeDhud");
}

public ProbeHud(id)
{
    set_hudmessage(255, 255, 255, 0.1, 0.12, 0, 0.0, 20.0, 0.0, 0.0, 1);
    show_hudmessage(id, "%s", "||^n|iiiiiiiiii|^n|WWWWWWWWWW|^n|^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;|");
    set_hudmessage(255, 255, 255, -1.0, 0.55, 0, 0.0, 20.0, 0.0, 0.0, 2);
    show_hudmessage(id, "%s", "WWW^nii^nAa^xd0;^x9f;^xd0;^xbf; ^xd0;^x81;^xd1;^x91; ^xd0;^xa9;^xd1;^x89; ^xd0;^xab;^xd1;^x8b; 0123456789 | é é € ✓ 🧪");
    return PLUGIN_HANDLED;
}

public ProbeDhud(id)
{
    set_dhudmessage(255, 255, 255, 0.1, 0.12, 0, 0.0, 20.0, 0.0, 0.0);
    show_dhudmessage(id, "%s", "||^n|iiiiiiiiii|^n|WWWWWWWWWW|^n|^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;^xd0;^x9c;|");
    set_dhudmessage(255, 255, 255, -1.0, 0.55, 0, 0.0, 20.0, 0.0, 0.0);
    show_dhudmessage(id, "%s", "WWW^nii^nAa^xd0;^x9f;^xd0;^xbf; ^xd0;^x81;^xd1;^x91; ^xd0;^xa9;^xd1;^x89; ^xd0;^xab;^xd1;^x8b; 0123456789 | é é € ✓ 🧪");
    return PLUGIN_HANDLED;
}
