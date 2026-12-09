#include <amxmodx>
#include <amxmisc>

public stock const PluginName[] = "Admin Flags Example";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "AMX Mod X";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Check a command issuer's administrative access flags.";

public plugin_init()
{
    register_concmd("amx_access_check", "cmd_access_check", ADMIN_KICK, "- checks player admin flags");
}

public cmd_access_check(id, level, cid)
{
    if (!cmd_access(id, level, cid, 1))
        return PLUGIN_HANDLED;

    new flags = get_user_flags(id);
    new flags_str[32];
    get_flags(flags, flags_str, charsmax(flags_str));

    console_print(id, "Flags: %s | Kick: %d | Full mod: %d | Any mod: %d",
        flags_str,
        has_flag(flags, ADMIN_KICK),
        has_all_flags(flags, ADMIN_KICK | ADMIN_BAN),
        has_any_flag(flags, ADMIN_KICK | ADMIN_BAN | ADMIN_SLAY)
    );

    return PLUGIN_HANDLED;
}

stock bool:has_flag(flags, flag)
{
    return (flags & flag) != 0;
}

stock bool:has_all_flags(flags, required)
{
    return (flags & required) == required;
}

stock bool:has_any_flag(flags, allowed)
{
    return (flags & allowed) != 0;
}
