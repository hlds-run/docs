---
title: How Map Manager Modular draws a clickable vote in GoldSrc
description: See how Mistrick’s optional map vote turns a camera, sprite entities and client commands into a graphical ballot without a custom client UI.
---

The clever part of **Map Manager: GUI** is not just that it shows pictures of maps. Mistrick builds one shared scene out of ordinary GoldSrc entities, then makes each player see a different cursor and highlight. The core still owns the ballot and counts the votes. The add-on changes how you choose an item without taking over how the winner is decided.

This walkthrough follows [GUI 0.0.7][gui] in the same pinned revision as [the Map Manager vote pipeline](../amxx-map-manager-vote-pipeline/). The source credits **Mistrick** as author, **[WPMG]PRoSToTeM@** and **Sanlerus** in the header, and **8dp** for the test models and sprites. [Mistrick’s announcement][announcement] calls the add-on experimental and links original previews. [The later screenshot pack][screenshots], credited to **Pokemoshka**, contains images for building a sprite pack; it is not the GUI implementation.

## One scene, many views

During [precache][scene], the plugin loads the background model and cursor sprite. It allocates one point-of-view entity, one cursor entity and nine tile entities. Positions are laid out in a 3×3 grid in a fixed, remote part of the map: from the camera, all tiles are at a common depth, and their horizontal and vertical positions follow the world Y and Z axes. The client renders the entities; the server does not send an HTML page, a VGUI dialog, or a separately rendered image for every player.

On [`mapm_vote_started`][api-start], the add-on asks the core to [suppress its text menu][api-block]. It reads the already prepared ballot through [the vote-item APIs][api-items], assigns models and frames to the tile entities, and moves each participating human client’s view to the same point using [`attach_view`][attach]. A view flag says which hosts are using the GUI. The [vote-start code][start] then installs the hooks that are needed only while this interface is active.

| Work | Shared for the vote | Specific to a viewer |
| --- | --- | --- |
| Scene layout | Camera, tile positions, sprite models, and each map’s frame range | Whether this host sees the GUI |
| Input | The same rectangles are used for hit testing | Previous angles and buttons, cursor offsets, hovered tile and whether the client voted |
| Snapshot | The same entity indexes are reused | Cursor origin, hover glow and the active sprite frame |

The distinction is visible in the [full-pack hooks][snapshots]. The pre-hook suppresses GUI entities for hosts not showing the GUI and hides unused tile slots. A separate [visibility hook][visibility] makes these scene entities pass the visibility check while the GUI is active. The post-hook writes the cursor origin and tile glow **into that host’s outgoing entity state**, using [`set_es`][set-es]. The cursor does not move globally every time somebody moves a mouse. For a hovered tile with a multi-frame preview, the add-on advances that viewer’s frame at half-second intervals, and stops advancing once they vote. Reusing shared entities without sharing presentation state is the design worth borrowing.

~~~mermaid
flowchart TD
  accTitle: How one shared vote scene produces a personal cursor and a recorded ballot
  A["Core starts vote with candidate items"] --> B["GUI configures shared sprites and attaches viewer cameras"]
  B --> C["Client command supplies view angles and buttons"]
  C --> D["GUI updates this viewer’s cursor and hit-tests tile"]
  D --> F["Snapshot sends personal cursor and hover state"]
  D --> E["New attack press adds one vote to the core"]
  E --> G["Finish or cancel restores view and removes temporary hooks"]
~~~

## Mouse motion without mouse coordinates

The [command callback][input] reads view angles and button flags from the ordinary client command with [`get_uc`][get-uc]. It subtracts the previous yaw and pitch, wraps a yaw jump across ±180°, flips the pitch delta for the vertical axis, and applies the configured sensitivity. Then it clamps both offsets before checking which tile rectangle contains the cursor. This is a relative pointer derived from movement input, not a cursor supplied by the operating system.

A hit alone is not a vote. On the [first attack-button press over a tile][click], the GUI marks the player as voted and calls [`mapm_add_vote_to_item`][api-vote] with one vote. Holding the button is not a new press, and the per-player voted flag prevents a second selection later in the same vote. The [core native][tally] receives an item and increment, not a player identity. A replacement frontend must supply its own one-vote-per-player logic rather than assuming this native does it.

## The graphics are data, not code

[`mappacks.ini`][packs] names a sprite pack, an optional scale and the ordered maps with their frame counts. Every pack reserves frame **0** for a missing map thumbnail and **1** for extending the current map. The parser starts map ranges at **2**; a map with six images consumes six consecutive frames. Reading the bundled [`maps.spr` header][sprite] gives **99 frames at 256×256**: the config adds up to 97 map-specific frames plus the two reserved ones. The [upstream pack instructions][announcement] also recommend staying within the sprite frame limit and using equally sized images.

The [lookup code][lookup] chooses the extend frame for the current-map item. For an uncataloged map it uses the placeholder frame and marks the tile for a label. On each vote countdown tick the [DHUD path][labels] sends that missing thumbnail’s map name as text; it is still a selectable item. That is a fallback **for artwork**, not a fallback from the graphical interface to the text ballot.

## Where the prototype needs care

- **Fallback and client builds.** The GUI is [commented out by default][plugins]. Once it calls the block native, the core’s countdown [skips its text menu][countdown]. This revision does not negotiate a per-client graphical capability or retry a graphical vote as a text ballot. Try it on the client builds, renderers and aspect ratios you support before enabling it publicly. For a reliable rollout, keep the text ballot available by disabling the optional GUI until that test succeeds. No client compatibility matrix was verified for this walkthrough.
- **Configuration and assets.** Use the exact distributed background, cursor and pack paths the first time, then change one pack at a time. If `mappacks.ini` is missing or unreadable, the [loader][loader] enters a fail state, rather than constructing a usable blank GUI. The [configuration warns][freeze] that freezing with flags stops the cursor; the GUI also [turns off the black-screen option][black-screen] if configured. Both are reminders that server effects can interfere with a view that uses live game input and rendering.
- **Capacity and teardown.** The core supports [up to ten items][capacity]; the GUI allocates nine tiles and [loops over the returned count][start] without clamping to nine. Check the **final** count, including extension and custom choices, before replacing the default menu. Normal completion and announced cancellation [restore the player’s view, re-enable the HUD and unregister all four hooks][cleanup]. An add-on that returns a [silent result abort][abort] does not send either of those completion notifications in this revision. Test stop, cancel, consecutive votes and any result-filtering extensions you run, not just one successful round.

A useful private-server check is to join as two clients, hover different tiles, and confirm their pointers and highlights differ. Use one map without art to check its text label, hold the attack button long enough to span multiple commands, and confirm the tally rises by one. Then cancel a second vote and make sure both clients regain their own views. This tests the three boundaries that make the design work: **input per player, rendering per recipient, and vote totals in the core**.

[gui]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L1-L37
[announcement]: https://forums.alliedmods.net/showthread.php?t=338215
[screenshots]: https://github.com/Mistrick/MapManagerModular/releases/tag/v3.3.1-screen
[scene]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L147-L199
[api-start]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L296-L303
[api-block]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L105-L110
[api-items]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L142-L161
[start]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L324-L375
[snapshots]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L547-L602
[visibility]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L604-L611
[input]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L448-L502
[click]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L504-L522
[api-vote]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L170-L180
[tally]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L365-L383
[packs]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/mappacks.ini#L1-L52
[sprite]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/sprites/map_manager/maps.spr
[lookup]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L294-L322
[labels]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L377-L393
[plugins]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/plugins-map_manager.ini#L70-L74
[countdown]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L699-L725
[loader]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L223-L291
[freeze]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/map_manager.cfg#L309-L321
[black-screen]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L128-L146
[capacity]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L18
[cleanup]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L413-L446
[abort]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L873-L889
[attach]: ../../reference/amxx/engine/attach_view/
[set-es]: ../../reference/amxx/fakemeta/set_es/
[get-uc]: ../../reference/amxx/fakemeta/get_uc/
