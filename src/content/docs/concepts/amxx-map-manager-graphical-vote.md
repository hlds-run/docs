---
title: How Map Manager Modular draws a clickable vote in GoldSrc
description: See how Mistrick’s optional map vote turns a camera, sprite entities and client commands into a graphical ballot without a custom client UI.
---

![Map Manager’s in-game map vote: the white cursor is over the green de_prodigy tile. Two maps use placeholder artwork, and the bottom-right tile extends the current map.](../../../assets/map-manager-graphical-vote-in-game.webp)

*The vote as a player sees it. The cursor is over de_prodigy; missing thumbnails still have selectable map names. [Original screenshot on Imgur](https://imgur.com/pCKLZIT).*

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

This is the mechanism that makes the GUI feel like a mouse-driven menu: **the displayed camera stays fixed, but ordinary input commands still report the player's evolving view angles**. The server does not read desktop mouse coordinates, send a screen-space cursor, or need a custom client menu. It interprets *changes* in those angles as motion over a fixed board and shows each viewer their own cursor sprite.

1. **Sample a command.** The active-viewer `FM_CmdStart` post-hook reads `UC_ViewAngles` and `UC_Buttons` through [`get_uc`][get-uc]. It keeps the previous angles and buttons per client. This is a relative input scheme: turning the same amount from two different headings adds the same displacement.
2. **Accumulate world-plane offsets.** The [input callback][input] wraps yaw differences beyond ±180°, adds `yawDelta × sensitivity` to world Y, and adds `−pitchDelta × sensitivity` to world Z. It clamps to **±140** and **±103** units respectively. The [ConVar][sensitivity] defaults to 2.5 and is read into the runtime sensitivity during plugin configuration. These are world units per degree, not pixels.
3. **Hit-test and render separately.** Add each Y/Z offset to the camera's origin. Hit tests use the tile plane at camera X + 144 and compare only Y and Z: a tile accepts a point within 28 units horizontally and 24 vertically of its center. The [snapshot hook][snapshots] puts the rendered cursor at camera X + 143, one unit toward the camera. The two planes share the same cursor offsets.

For example, from cursor offsets `(0, 0)`, a yaw change of **179° → −179°** gives a raw delta of −358°, wrapped to **+2°**. Pitch **4° → 7°** contributes **−3°** after the sign flip. With sensitivity 2.5, the offsets become **Y = +5, Z = −7.5**, still inside the middle tile. This also explains why the sprite can move when the rendered camera does not rotate.

![The wrapped yaw and inverted pitch changes become Y and Z offsets inside the center tile; the camera stays fixed.](../../../assets/map-manager-angle-cursor.svg)

**Don't** map absolute yaw directly to cursor position or apply the raw yaw subtraction: the view can cross ±180° without a large mouse movement, but the pointer would snap to a board edge. **Do** seed a new pointer session from its first valid command, wrap the delta, keep per-viewer offsets and clamp the board coordinates. The pinned revision stores prior samples in static slot arrays and does not explicitly seed them at attachment; test first-frame movement and slot reuse rather than assuming these boundaries are covered.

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

[sensitivity]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L119-L136
