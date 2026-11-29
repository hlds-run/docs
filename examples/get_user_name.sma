#include <amxmodx>

public greet_player(id)
{
    new name[MAX_NAME_LENGTH];
    get_user_name(id, name, charsmax(name));
    client_print(id, print_chat, "Hello, %s!", name);
}
