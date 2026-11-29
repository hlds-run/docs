#include <amxmodx>
#include <hamsandwich>

public plugin_init()
{
    RegisterHam(Ham_Spawn, "player", "on_player_spawn", 1);
}

public on_player_spawn(id)
{
    if (is_user_alive(id))
        client_print(id, print_chat, "You spawned.");
}
