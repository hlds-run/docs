# Vendored CS Viewer

Upstream: [Elkhan-Isayev/cs-viewer](https://github.com/Elkhan-Isayev/cs-viewer).
Exact source revision: [0119107125ab7f6d09956101716db894d9f586fd](https://github.com/Elkhan-Isayev/cs-viewer/tree/0119107125ab7f6d09956101716db894d9f586fd).
The upstream MIT license remains in LICENSE. The site notice is in public/licenses/cs-viewer.txt and also credits Three.js. This is independently adapted to the local-file dependencies of HLDS.run Docs, not an official Valve tool.

Vendored modules are TypeScript source: BSP parsing/rendering, DEM decoding, Studio MDL rendering, and the embeddable viewport. Local modifications inject an in-memory asset source for game files and drop directories, resolve external WAD miptex and bound those reads, and make the widget abortable, accessible and suspendable when its Asset Studio panel is hidden. The tool pane passes a local asset source and never uses the upstream HTTP asset mode. The upstream code still supports that mode for legacy embedding.

No demo, Valve model, map, texture, sound, generated JS bundle, screenshots, example application, or package lock is included here. The app builds these source modules with its own Vite/TypeScript setup. Tested upstream dependency versions: three 0.172.0 and @types/three 0.172.0.

This is a WebGL2 spectator reconstruction. It does not execute GoldSrc or promise exact engine, mod, protocol, HUD, or audio fidelity. A local DEM needs its matching BSP; additional models, skybox, WADs, and sounds have to come from the user's selected assets.
