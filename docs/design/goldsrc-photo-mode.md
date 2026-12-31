# GoldSrc Studio Photo Mode

## Design references

Use common game-photography conventions rather than copying the appearance of a specific game's user interface.

- [Forza Motorsport photo guide](https://support.forza.net/hc/en-us/articles/360005425833-FM7-Photos-and-Gallery): quick effect presets alongside adjustable camera and image settings.
- [Forza Horizon 5 photo guide](https://forza.net/news/forza-photo-guide): composing with zoom, focus and aperture, and deliberately creating a miniature look.
- [Gran Turismo 7 Scapes effects](https://www.gran-turismo.com/us/gt7/manual/scapes/04): starting from a preset, refining individual effects and recalling prior looks.
- [Ghost of Yōtei photo mode](https://blog.playstation.com/2025/09/24/ghost-of-yotei-photo-mode-features-detailed-tips-guide/): practical lens choices, camera angle and retaining customization across photo sessions.

## Workflow

1. Open a BSP map and choose Photo Mode. Use the existing Fly, Walk or Orbit camera.
2. **Camera:** frame ratio, roll, guides, clean overlay toggle, freeze water/model animation, lens and focus presets. Use the existing viewport settings for detailed focal distance/range, AO and lighting.
3. **Looks:** select from visual swatches, adjust intensity, refine individual color controls, or save a named local look. Swatches suggest the color palette; the actual current map updates in the canvas.
4. **Export:** choose render scale and capture a PNG without guides. The output follows the framed composition. On touch devices, the full-screen photo view and scrollable bottom panel keep shutter and tabs reachable; Compose dismisses the controls.
5. Exit Photo Mode; the ordinary map renderer and source BSP remain unchanged. Lens and world appearance adjustments use the existing viewport settings.

Keyboard shortcuts are scoped to the focused map canvas: P toggles Photo Mode, H toggles photo controls, G toggles guides, F picks focus, and K captures. Modifier shortcuts and existing movement keys are unaffected. Touch users have equivalent visible actions.

## Aperture shape

Camera → Focus → Bokeh shape (also in viewport DOF settings) offers Round, Triangle, Square, Hexagon, Star and Heart. These are bounded, screen-space aperture kernels: the selected shape changes defocused highlights, not the in-focus image or baked maps. Round keeps the existing 16-tap blur; other apertures sample their geometry with a deterministic grid and a fixed maximum of 128 taps in the same depth-aware pass. Point-like highlights at very large blur radii are an approximation, not a physical lens simulation. PNG uses the same kernel and resolution scaling as the viewport.

## Edge quality

Auto Edge smoothing uses hardware MSAA in the ordinary viewport and a final FXAA pass for single-sample depth-of-field output or when hardware antialiasing is unavailable. The FXAA option applies the pass to all shaded views; Native MSAA only skips the extra pass. Wireframe and editor outlines remain unfiltered. FXAA precedes photo grading and grain, and both the live viewport and PNG use the same path. The depth-of-field color/depth target retains viewport or export resolution within the 8 MP and 4096-pixel limits, so sharp geometry is not needlessly downsampled.

Antialiasing smooths rasterized edges, not the original BSP polygon shape or texture detail.

## Limits and follow-up

GoldSrc's BSP lightmaps are baked. The initial workflow uses non-destructive image grading rather than claiming to change the map's real time of day or weather. The full-screen photo path is distinct from pointer-locked Play. Further useful effects to evaluate independently are a variable vignette radius, lens distortion, chromatic aberration, selective bloom and saved camera viewpoints. Additional effects must preserve the neutral render, support mobile budgets, and match PNG export.
