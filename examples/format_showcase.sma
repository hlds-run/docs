#include <amxmodx>
#pragma semicolon 0

public stock const PluginName[] = "Format Demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "Playground";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Demonstrate the Strict AMXX formatter on a server message.";

public     plugin_init     (       )


{
	if (      get_playersnum(   )>0)        {
		server_print       ("Players are online.")


	}
	else    {
		server_print  ( "Nobody is online." )
	}
}
