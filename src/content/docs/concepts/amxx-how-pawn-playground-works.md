---
title: How Pawn Playground works
description: Follow a local AMX Mod X build from the browser editor to the downloaded plugin, and see exactly what a shared workspace link contains.
---

[Pawn Playground](../../tools/pawn-playground/) downloads a compiler and runs it **in your browser**. You can try different AMX Mod X versions without installing each one. The tool does not upload your Pawn source or project files to a build server. It produces an `.amxx` file, but it does not load or run that file in GoldSrc.

## What happens when you click Compile

1. **The editor takes a snapshot.** CodeMirror shows the text in your tabs. The page gathers `plugin.sma`, the additional files you opened or created, and the selected compiler settings. It passes that snapshot to a [Web Worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers), a background task in the same browser, not a remote service.
2. **The worker loads the selected compiler and include pack.** WebAssembly (WASM) runs the **compiler**, not your resulting plugin. A temporary [in-memory file system](https://emscripten.org/docs/porting/files/file_systems_overview.html#emscripten-file-system-architecture) gives the compiler ordinary paths to read: `/work` for `plugin.sma`, `/extra` for project files, and `/include` for the standard headers. An older AMX Mod X build uses its matching headers. Nova currently uses the 1.10.0.5490 standard headers. That is why the same code can compile with one selection but report an unknown native with another.
3. **The worker returns diagnostics and, on success, plugin bytes.** Your browser shows the log and links diagnostics to openable workspace files. **Download .amxx** saves those bytes from the browser; it is not a request for a file stored on the site. The worker and its temporary files are discarded when the build ends.

~~~mermaid
flowchart TD
  accTitle: The editor sends source to a browser worker and gets back diagnostics and plugin bytes
  A["CodeMirror: files and build settings"] --> B["Browser worker: WASM compiler + in-memory files"]
  S["Static site: compiler assets and matching include pack"] --> B
  B --> C["Compiler output and local .amxx download"]
~~~

The browser still requests the page and static assets, including a compiler and its headers when needed. This is not a promise that the site makes no network requests or records no visits. The important distinction is that the **compile job** passes code, settings, and output between the page and its local worker; there is no compilation API receiving those contents.

## What stays in the tab, and what you choose to share

| Action | What happens to your work |
| --- | --- |
| Enable an API include package | Select its checkbox in the API include library. The pinned headers are available to the compiler without appearing in Explorer. Add the normal `#include` directive to use them. Shared workspaces keep the package selection, and ZIP exports include the headers. |
| Edit or open files | The editor keeps the working copy in the current tab. The tool does not write changes back to your original files or save edits across reloads. Copy out your source before leaving. |
| Download a build | A local `.amxx` file goes to your browser’s downloads. That file does not save the editable workspace. |
| Copy workspace link | The tool compresses a snapshot of the source, additional files, compiler choice, build settings and open tabs into the URL after `#workspace=`. It does **not** include the compiled plugin. Opening the link restores that snapshot; the recipient must click **Compile** themselves. |

The browser [does not send URL fragments](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment) as part of the HTTP request for the page. That does **not** make a workspace link private. The payload is compressed, not encrypted. Anyone who gets the full link can read the included source and build settings, so do not put credentials or code you cannot share in it. A link is a snapshot, not an autosave or a live collaboration session.

Links also have a size limit separate from the compiler’s workspace limit. If **Copy workspace link** says the workspace is too large, keep the full project in local files or a repository and share a small reproducer instead.

Try a ready-to-build two-file example in [Use AMX Mod X compiler options](../../guides/amxx-use-compiler-options/#pass-a-number-into-the-build). If you are comparing builds for a real server, use the same AMX Mod X version, project includes and relevant flags, then [test the resulting plugin on your server](../../tutorials/amxx-first-plugin/). For the exact compiler snapshots and how the WASM ports are built, see [Playground compiler sources and licenses](../../playground-runtime/README.md).
