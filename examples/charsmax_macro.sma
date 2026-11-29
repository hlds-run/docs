#include <amxmodx>

public get_player_name(id)
{
    new name[MAX_NAME_LENGTH];
    get_user_name(id, name, charsmax(name));
}
