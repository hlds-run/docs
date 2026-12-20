# GoldSrc creator-tool map

[GoldSrc Asset Studio](../src/pages/tools/goldsrc-asset-studio.astro) is one workspace with format-specific panels. Opening or exporting a file should not require uploading it. Keep user files local, fetch only allowlisted stock data when needed, use authored demos for browser smoke tests, and state actual limits in each panel.

## What to build and what to use as the reference

| Work | Reference | Studio target |
| --- | --- | --- |
| Review and edit compiled models | [Half-Life Asset Manager 3.0](https://github.com/SamVanheer/HalfLifeAssetManager/releases/tag/HLAM-V3.0.0), [Valve Studio format](https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/engine/studio.h) | Open MDL and companions, scrub animation, inspect pose and collision data, edit and export a copy. Use the full-screen workbench with textured, solid, and wireframe modes. Measure in source units. |
| Build a model from sources | [Valve SDK model compiler](https://github.com/ValveSoftware/halflife/tree/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/studiomdl) | Import or export SMD sequences and meshes, inspect QC, then add a browser compiler or use a reproducible documented native compilation. Test round trips against fixtures. |
| Create sprites | [Valve sprite compiler](https://github.com/ValveSoftware/halflife/tree/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/sprgen) | Preview frames and palette, export PNG. Follow with image-to-SPR assembly, origin and group timings, indexed palette/alpha handling, byte-level validation. |
| Make a texture pack | [Valve qlumpy](https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/qlumpy/quakegrb.c) | Browse and extract WAD mips. Follow with create, replace, maintain mask convention and generate mipmaps, then validate in a map. |
| Inspect and package a map | [ReHLDS BSP structures](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/public/rehlds/bspfile.h), [BSPGuy](https://github.com/wootguy/bspguy) | Fly or walk through a compiled BSP with local WADs. Inspect baked light independently of materials, trace spawn directions, and locate brush and point entities. Review missing dependencies and a proposed `.res` list. Keep Hammer/J.A.C.K. source editing and BSP compilation as separate later steps. |
| Browse game archives | [Source 2 Viewer](https://github.com/ValveResourceFormat/ValveResourceFormat) for workspace pattern, not file format | Open a PAK and send supported entries directly to the right Studio panel; extract only entries the user chooses. Follow with archive packaging and preflight checks. |
| Prepare map and plugin sounds | [GoldSrc positional WAV guide](https://hlds-run.github.io/docs/guides/goldsrc-emit-sound-cues/) | Local waveform, trim, fades, mono PCM WAV and optional loop metadata. Native browser decoding varies; consider broader offline transcode only with clearly licensed codec components. |
| Review game demos | [cs-viewer](https://github.com/Elkhan-Isayev/cs-viewer), [hlviewer.js](https://github.com/skyrim/hlviewer.js) | Inspect DEM metadata separately from replay. For actual replay, pin an engine or reconstruction implementation and resolve local BSP/WAD/MDL/audio files. Test POV and HLTV separately; document network-protocol support, missing textures, camera/voice caveats. |
| Review video | Browser container and codec support | Play a decoded file, capture a PNG, add exportable markers. Follow with browser-supported trim/export and extraction from replay. Do not label review as non-destructive codec-independent editing unless verified. |
| Add server behavior and HUD | [HLDS.run Docs tools](https://hlds-run.github.io/docs/tools/) | Keep Pawn Playground, HLDS Simulator, Inspector, dictionary and HUD generator as established entry points and add contextual links rather than redundant implementations. |

## Editor workspace

The [workspace UX design and delivery plan](design/goldsrc-studio-ux.md) covers the common session, desktop and phone layouts, and end-to-end migration gates.

Use the [Unreal Editor layout](https://dev.epicgames.com/documentation/unreal-engine/unreal-editor-interface) as a navigation reference: viewport, an Outliner and Details to its right, and a bottom Content Drawer. Asset Studio uses the existing workbench components and theme. For input assets, the drawer is local to this session.

BSP entity labels and key descriptions come from the pinned ReGameDLL FGD source fetched over HTTPS. BSP, WAD and SPR bytes do not leave the browser. Users can replace the catalog with a local FGD; files referenced by inclusions and sprite paths are never fetched. Entity markers use a matching user-selected SPR or a fallback glyph. The map workspace remains an inspector, not a brush authoring or BSP compilation tool.

See [Native CS 1.6 render comparisons](goldsrc-native-capture.md) for controlled, local reference frames and quantitative rendering regression tests.

## Map inspection limits

- Walk uses stock ReGameDLL ground, air, jump and duck branches with BSP hulls. Static liquids, currents, clear ledge exits, ladder brushes and steep-slope sliding are covered; moving entities, full engine base-velocity carry, game-DLL triggers and exact weapon or server cvars are not simulated. Touch controls separate the analog movement pad from camera gestures.
- Viewport settings separate material filtering from baked lighting. The default Classic profile uses a static-light reference based on the [compatible Xash GL renderer](https://github.com/FWGS/xash3d-fwgs/tree/34ed1e23016aded606f7b9f3f0da0554f8861e47), with no extra display gamma or brightness offset. Studio is a brighter alternative. This is not a pixel match for a native Counter-Strike client.
- On stock de_train, combine `valve/halflife.wad` and `cstrike/cs_bdog.wad` to resolve the rendered texture references.
- Save map PNG captures actual viewport pixels without UI. Optional screen-space ambient occlusion darkens contact areas only for inspection and is off by default; it does not change compiled lightmaps or emulate ray tracing.
- Native sky appears through the inward face of BSP sky surfaces, not as a lid over the outside overview. The sky pass stays behind opaque walls at covered edges. The optional tinted overlay only marks the original sky faces. It does not create roofs or change collision.
- Liquid textures warp even while the viewer camera is stationary. Translucent func_water brushes keep their authored opacity instead of blocking the floor like opaque stone. This does not simulate dynamic water levels, engine-specific underwater fog, or brush movement.
- Textured and additive brush effects retain their authored opacity in 3D, including windows. Alpha-tested gates and other cutouts use a separate material path.
- Maps can show supported stock point-entity models at their authored positions. Hostage previews drop to nearby walkable floors and take local baked lighting, without changing BSP coordinates or simulating NPC behavior. The entity list and marker fallback remain available.
- With stock de_dust2, open `cstrike/cs_dust.wad` and `valve/halflife.wad` locally. The lamp textures `+0~FIFTIES_LGT2` and `+A~FIFTIES_LGT2` are in `halflife.wad`. WADs provide texture pixels; changing them does not rebake the BSP's lighting.

## Stock runtime data

The separately versioned public HLDS.run asset catalog serves data-only stock assets for Counter-Strike 1.6 from verified [HLDS.run GoldSrc downloads](https://github.com/hlds-run/goldsrc-builds/releases/tag/public). The catalog is opened only when needed. A selected stock map downloads its BSP and, if local WADs are not sufficient, a compact map-specific WAD. A user's custom BSP cannot match a stock map merely by filename: the compact map-specific subset requires an exact stock fingerprint. Other BSPs can use standard WADs explicitly named by worldspawn. The catalog does not load all WADs at startup; local WADs are tried first, then only required declared stock archives. Custom WADs remain a manual import. Replay loads known missing models, sky textures and sound files only on demand. No native game executables or scripts are packaged, and no user-selected bytes are uploaded. Maps load the six original sky faces only when the BSP declares a matching stock sky and the 3D view contains sky surfaces. An offline or failed catalog does not prevent local imports.

## Map packages

Asset Studio opens ZIP, RAR, 7z, TAR and gzip- or bzip2-compressed TAR in a dedicated local worker. Only supported game files are retained. The importer keeps each mod folder separate, requires a selection when more than one BSP is present, and prefers the chosen map’s archive resources over stock. The archive is never sent anywhere. Password-protected archives, split volumes, nested archives and some uncommon compression methods are not supported. Packaged audio is available for inspection rather than simulated as in-map sound. For local archive-import development, run `bash scripts/build-map-archive.sh` with Go 1.26.11 before starting Astro. The generated decoder is loaded only when opening an archive; CI rebuilds it for the published site.

## Environment and model texture authoring

- Skybox editor accepts six faces or a 2:1 panorama. Rotate and mirror faces separately, then export six named 24-bit TGAs for the game’s sky folder. Validate orientation in the target game.
- Overview editor creates a spectator BMP and TXT pair from 4:3 artwork or a draft top-down BSP outline. The outline only uses world edges; overlapping floors and props still require manual review. This does not edit the in-game radar skin.
- The MDL texture editor imports same-size images or edits the existing indexed palette. Masked transparency and team-colour ramps are handled separately. Apply saves a local MDL or texture companion copy; previewing does not modify the source.

## Publication gates

1. Parser fixtures include malformed inputs and at least one independently validated asset per format.
2. Browser smoke runs via the published-tool route, not a component-only example. Report supported panes and missing behavior explicitly.
3. No remote asset upload or silent third-party forwarding. Allowlisted stock data is versioned, reproducible, and loaded separately on demand.
4. Production deployments follow normal validation; a desktop feature is not equivalent to a browser substitute until the replacement workflow is tested.
