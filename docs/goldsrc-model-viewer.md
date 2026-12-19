# GoldSrc Model Viewer: acceptance checks

Use [Half-Life Asset Manager 3.0.0](https://github.com/SamVanheer/HalfLifeAssetManager/releases/tag/HLAM-V3.0.0) as a feature reference, not a source dependency. This workbench reads files on the client and uses the HLDS.run Docs interface.

| Workflow | Acceptance check |
| --- | --- |
| Local file loading | Open an IDST v10 file with embedded textures, then a model with T.mdl and an IDSQ animation. Fail clearly when required files are missing or the model is another format. No model bytes leave the browser. |
| Geometry and texture rendering | Change one body part without affecting another; switch two skin families; check a masked texture, additive, chrome and flat shading against fixtures. |
| Animation | Seek exact frames, single-step, loop, change speed, adjust controllers and exercise 2-, 4- and 9-way blends. Compare coordinates at fixed inputs, not pixels in a screenshot. |
| Inspection | Show model bounds, bone-relative hitboxes, bones, attachments and UVs. Verify that boxes follow the correct bones and that size readouts use Studio units. |
| Editing | Change a model field, sequence or hitbox, undo/redo, and reopen the saved file. Export/import an indexed texture and test a separate texture companion. Unchanged bytes should remain unchanged. |
| Browser | Open the sample and a real fixture from the shipped tool entry on a desktop and narrow viewport. Exercise mouse and touch input; confirm an unsupported WebGL context has a useful error. |
| Remaining parity | Track asset transforms, model conversion, sequence-event audio, game configuration and equivalent file handoff separately until verified. Browser file pickers cannot discover games installed elsewhere on the machine. |

Coordinates in the raw Studio file use 32-bit floats. The model does not define a universal physical scale. Compare fixed-frame geometry to a known reference and report differences in Studio units; convert to millimetres only under a deliberate project conversion.
