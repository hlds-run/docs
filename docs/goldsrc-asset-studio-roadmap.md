# GoldSrc creator-tool map

[GoldSrc Asset Studio](../src/pages/tools/goldsrc-asset-studio.astro) is one workspace with format-specific panels. Opening or exporting a file should not require uploading it. Keep game assets user-supplied, use authored demos for browser smoke tests, and state actual limits in each panel.

## What to build and what to use as the reference

| Work | Reference | Studio target |
| --- | --- | --- |
| Review and edit compiled models | [Half-Life Asset Manager 3.0](https://github.com/SamVanheer/HalfLifeAssetManager/releases/tag/HLAM-V3.0.0), [Valve Studio format](https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/engine/studio.h) | Open MDL and companions, scrub animation, inspect pose and collision data, edit and export a copy. Use the full-screen workbench with textured, solid, and wireframe modes. Measure in source units. |
| Build a model from sources | [Valve SDK model compiler](https://github.com/ValveSoftware/halflife/tree/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/studiomdl) | Import or export SMD sequences and meshes, inspect QC, then add a browser compiler or use a reproducible documented native compilation. Test round trips against fixtures. |
| Create sprites | [Valve sprite compiler](https://github.com/ValveSoftware/halflife/tree/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/sprgen) | Preview frames and palette, export PNG. Follow with image-to-SPR assembly, origin and group timings, indexed palette/alpha handling, byte-level validation. |
| Make a texture pack | [Valve qlumpy](https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/qlumpy/quakegrb.c) | Browse and extract WAD mips. Follow with create, replace, maintain mask convention and generate mipmaps, then validate in a map. |
| Inspect and package a map | [ReHLDS BSP structures](https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/public/rehlds/bspfile.h), [GoldSrc BSP Viewer](https://github.com/urgorri/goldsrc-bsp-viewer) | Fly through a compiled BSP in textured, solid, or wireframe mode with local WADs; inspect its orthographic layout, entities, spawns, missing dependencies and a proposed `.res` list. Keep Hammer/J.A.C.K. source editing and BSP compilation as separate later steps. |
| Browse game archives | [Source 2 Viewer](https://github.com/ValveResourceFormat/ValveResourceFormat) for workspace pattern, not file format | Open a PAK and send supported entries directly to the right Studio panel; extract only entries the user chooses. Follow with archive packaging and preflight checks. |
| Prepare map and plugin sounds | [GoldSrc positional WAV guide](https://hlds-run.github.io/docs/guides/goldsrc-emit-sound-cues/) | Local waveform, trim, fades, mono PCM WAV and optional loop metadata. Native browser decoding varies; consider broader offline transcode only with clearly licensed codec components. |
| Review game demos | [cs-viewer](https://github.com/Elkhan-Isayev/cs-viewer), [hlviewer.js](https://github.com/skyrim/hlviewer.js) | Inspect DEM metadata separately from replay. For actual replay, pin an engine or reconstruction implementation and resolve local BSP/WAD/MDL/audio files. Test POV and HLTV separately; document network-protocol support, missing textures, camera/voice caveats. |
| Review video | Browser container and codec support | Play a decoded file, capture a PNG, add exportable markers. Follow with browser-supported trim/export and extraction from replay. Do not label review as non-destructive codec-independent editing unless verified. |
| Add server behavior and HUD | [HLDS.run Docs tools](https://hlds-run.github.io/docs/tools/) | Keep Pawn Playground, HLDS Simulator, Inspector, dictionary and HUD generator as established entry points and add contextual links rather than redundant implementations. |

## Publication gates

1. Parser fixtures include malformed inputs and at least one independently validated asset per format.
2. Browser smoke runs via the published-tool route, not a component-only example. Report supported panes and missing behavior explicitly.
3. No bundled game assets, remote asset upload, or silent third-party forwarding. Downloads should be inspectable and reproducible.
4. Production deployments follow normal validation; a desktop feature is not equivalent to a browser substitute until the replacement workflow is tested.
