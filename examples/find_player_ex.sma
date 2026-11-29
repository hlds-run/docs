#include <amxmodx>

public find_named_player(const name[])
{
    return find_player_ex(FindPlayer_MatchName, name);
}
