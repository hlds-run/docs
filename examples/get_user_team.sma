#include <amxmodx>

public show_team(id)
{
    new team[16];
    get_user_team(id, team, charsmax(team));
    client_print(id, print_chat, "%s", team);
}
