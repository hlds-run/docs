#include <amxmodx>

public count_alive()
{
    new players[MAX_PLAYERS], count;
    get_players_ex(players, count, GetPlayers_ExcludeDead);
    return count;
}
