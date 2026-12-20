# CS 1.6 reference captures

<a id="&#1082;&#1072;&#1082;-&#1089;&#1088;&#1072;&#1074;&#1085;&#1080;&#1074;&#1072;&#1090;&#1100;"></a>

## How to compare

1. Capture two lossless PNGs from the same reference viewpoint in a legitimately installed Steam CS 1.6 client to check that the reference is reproducible. Record the build and Steam branch, OS, GPU and driver, render mode, frame size, brightness, gamma, filtering, and antialiasing. Keep the original PNGs; do not convert to JPEG or resave them in an editor.
2. Record the map and its dependencies, camera coordinates and angles, FOV and aspect ratio, HUD and weapon state, frame timing, and lightstyle phase. For a model, also record its map position, animation frame, skin, and bodygroup. Recreate the scene in Asset Studio and export a PNG at the same physical pixel dimensions. For the first comparison, prefer a static reference scene with fixed cameras if one is available.
3. Compare the entire frame. If you cannot disable the UI or HUD, use the same explicit crop or mask for both frames. White mask pixels include pixels; black and transparent pixels exclude them. Do not mask out rendering errors.

```sh
node scripts/compare-goldsrc-captures.mjs native.png browser.png --heatmap diff.png
node scripts/compare-goldsrc-captures.mjs native.png browser.png --crop 0,0,800,600 --mask include.png
```

The script neither resizes nor aligns frames. It compares opaque sRGB pixels and reports the exact-match fraction (0–1), MAE (0–255), and PSNR in decibels (`null` means a perfect match and infinite PSNR). Red on the heatmap shows the largest color-channel difference, amplified by 4; excluded pixels are transparent. The mask must match the original frame size. Inspect the images too: shifted edges and incorrect lighting can yield the same error score.

**Maps:** Check geometry, textures/WADs, and sky first. Then compare BSP lightmaps, animated lightstyles, gamma, transparent materials, and decals. **Models:** Compare the same MDL in bright, dark, and colored areas of the map; test fullbright, flatshade, chrome, masked, and additive materials separately. A model under generic preview lighting is not a CS 1.6 reference.

## English summary

Capture lossless PNGs from an authorized, pinned Steam CS 1.6 client and from Asset Studio. Take two native references first to check repeatability. Match build, assets, renderer and GPU settings, viewport, camera/FOV, HUD/viewmodel, map/lighting phase, and model pose/skin/bodygroup. Use the command above. Compare static BSP geometry and WAD textures before lightmaps, animated lightstyles, gamma and special materials. Judge Studio models in the same BSP light probes, not under a generic preview light. Crop/mask are explicit; the tool never aligns or resizes an image. RGB exact rate, MAE, PSNR, and the optional heatmap are checks, not a proof of native equivalence.

Valve's [Studio renderer SDK](https://github.com/ValveSoftware/halflife/blob/master/cl_dll/StudioModelRenderer.cpp) calls into the engine for lighting. [Xash3D-FWGS](https://github.com/FWGS/xash3d-fwgs/blob/master/ref/gl/gl_studio.c) is useful for understanding related rendering behavior, not as the CS 1.6 reference client. No native client or game assets are bundled with this tool.
