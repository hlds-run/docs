#include <amxmodx>

public can_kick(id)
{
    return (get_user_flags(id) & ADMIN_KICK) != 0;
}
