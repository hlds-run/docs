#include <amxmodx>

public can_remove_player(id)
{
    return (get_user_flags(id) & ADMIN_KICK) != 0;
}
