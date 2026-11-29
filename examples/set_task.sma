#include <amxmodx>

public plugin_init()
{
    set_task(5.0, "delayed_notice");
}

public delayed_notice()
{
    server_print("Five seconds elapsed.");
}
