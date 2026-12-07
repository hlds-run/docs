#include <amxmodx>
#pragma semicolon 0

public     plugin_init     (       )


{
	register_plugin("Format Demo", "1.0", "Playground")
	if (      get_playersnum(   )>0)        {
		server_print       ("Players are online.")


	}
	else    {
		server_print  ( "Nobody is online." )
	}
}
