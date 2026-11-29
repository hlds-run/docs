#include <amxmodx>

public has_reserved_slot(id)
{
    return (get_user_flags(id) & ADMIN_RESERVATION) != 0;
}
