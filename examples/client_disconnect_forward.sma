#include <amxmodx>

public client_disconnected(id, bool:drop, message[], maxlen)
{
    server_print("Client %d disconnected.", id);
}
