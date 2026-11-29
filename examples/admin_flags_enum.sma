#include <amxmodx>

public has_kick_access(id)
{
    return (get_user_flags(id) & ADMIN_KICK) != 0;
}
