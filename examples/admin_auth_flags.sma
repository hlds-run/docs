#include <amxmodx>

public enable_authid_check()
{
    set_pcvar_num(register_cvar("amx_reservation", "1"), FLAG_AUTHID);
}
