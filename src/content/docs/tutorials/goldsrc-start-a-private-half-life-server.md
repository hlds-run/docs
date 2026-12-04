---
title: Start a private Half-Life dedicated server on Linux
description: Choose the Half-Life game directory, start on a known map, then verify the active map from the server console.
---

Before adding Metamod or an AMX Mod X plugin, start the unmodified server once. If it can load a stock map, you have a baseline to compare against when an add-on changes its behavior. This walkthrough is for the original **Half-Life** and its GoldSrc dedicated server, not Half-Life: Source.

You'll need a Linux machine or VM and a complete Half-Life Dedicated Server installation. Use [Valve's standalone dedicated server download instructions](https://help.steampowered.com/en/faqs/view/5E9C-65C2-C968-98DC) to get SteamCMD. Keep the installation for this exercise separate from any server people already play on.

## Check the server and the game directory

In your Linux terminal, open the server installation folder. It should contain `hlds_run` and `hlds_linux`. Stay in that folder while launching the server. The game folder for Half-Life is `valve`, not `cstrike`.

~~~sh
ls -ld hlds_run hlds_linux valve
file hlds_linux
~~~

`hlds_run` launches the server. `hlds_linux` is the Linux executable, typically a 32-bit x86 binary. On a 64-bit Linux host, a 32-bit executable still needs a compatible runtime. If the launcher or `valve` directory is missing, finish installing the base server instead of substituting random files.

![The file command identifies hlds_linux as a 32-bit Intel x86 ELF executable from the ReHLDS 3.15.0.896 archive.](../../../assets/goldsrc-hlds-linux-binary.webp)

*Actual inspection of the Linux server executable in the [ReHLDS 3.15.0.896 release](https://github.com/rehlds/ReHLDS/releases/tag/3.15.0.896), an alternative engine distribution. This check verifies the executable's format, not a successful map load. The archive is not the complete Valve game installation. You don't need ReHLDS for this tutorial.*

## Start the server on the same machine as your test client

Keep inbound UDP port 27015 blocked on external interfaces before starting. Use a disconnected test machine or a VM with no external network if you don't control the firewall. Then choose a stock multiplayer map such as `stalkyard`:

~~~sh
./hlds_run -console -game valve -port 27015 -nomaster \
  +ip 127.0.0.1 +sv_lan 1 +maxplayers 4 +map stalkyard
~~~

`-game valve` selects Half-Life. `+map stalkyard` is the initial map. `127.0.0.1` is the address of **this machine only**. The bind option requests that address; keep the firewall guard in place because startup options can behave differently between builds. In a separate shell, `ss -lun | grep ":27015 "` shows where the UDP port is listening. If it shows a wildcard or external address, stop the server if you cannot confirm that the port is isolated. A client on the host OS can't use loopback to reach a server inside a separate VM; for this walkthrough, keep the server and client in the same environment.

## Read the result in the server console

Once the server stops scrolling through startup messages, type these commands into its console, not into a new Linux shell:

~~~text
status
maps stalkyard
~~~

`status` should report the current map. Check that it says `stalkyard`. If a local Half-Life client is available, open the in-game console and enter `connect 127.0.0.1:27015`. Joining proves more than a successful process launch does: the client and server exchanged enough data to enter the map.

If the server reports an unknown map or cannot read the map, first check the selected game directory. The [map-file guide](../../guides/goldsrc-check-half-life-map-file/) shows how to check a loose map. If startup reports an already-used port, shut down the other test server or choose a free port, then use that same port to connect. If you see a missing game file during startup, fix the installation before adding plugins. Type `quit` in the server console to stop the server when you're done.

See [Valve's Half-Life server console guide](https://help.steampowered.com/en/faqs/view/081A-106F-B906-1A7A) for map listing and server commands. Once the unmodified server works, use it for the [GoldSrc Metamod C++ lab](../metamod-cpp-setup/) or prepare to [write an AMX Mod X plugin](../amxx-before-your-first-plugin/).
