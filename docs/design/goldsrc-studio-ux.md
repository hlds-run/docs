# GoldSrc Asset Studio: workspace design

**Status:** target design and staged delivery, not a description of the current production UI. [Open the interactive wireframe](goldsrc-studio-ux-wireframe.html) by downloading the HTML and opening it locally. It contains authored placeholder content, makes no network requests and does not edit real files.

## The job to be done

“When I have a GoldSrc asset, let me open, check, change and ship it without learning five tools or reopening the same file.” A mapper and a model author share the same workflow, not necessarily the same workspaces. A sound, model, sprite or texture must open and export without creating or opening a map. A game folder is a source to browse, not a mandatory project format.

### Baseline and priority

Baseline: source review on main at `3f42da3`, existing browser acceptance tests, and reported friction. This is a heuristic review, not a completed study with participants. Use severity (blocked / costly / polish), affected journeys and regression risk to order releases.

| Observation | Risk | Decision |
| --- | --- | --- |
| The shell shows asset types; maps and sprites add another row of tool tabs. Import entry points are split between the shell and some panels. | High: finding the correct button requires knowing the format and the hierarchy. | Make one global import entry useful from every screen; show tool-specific input only when resolving a dependency. Do not remove equivalent capabilities or deep links. |
| Content Drawer mixes retained documents with recent inputs; open state is a badge on selected rows. | High: returning to a draft is visually similar to replacing it. | Expose Open documents separately from Recent imports and Game folder. An open document is identified by its session ID, never by filename. |
| Map point icons and model material picks now lead to details; keyboard and alternate selection live in existing lists. | Medium: tools have inconsistent selection affordances. | Standardize selection feedback and affordances first, not gesture mechanics. Keep the existing map and model click/tap behavior. |
| Import errors live in different tools; archive import may require a map choice, and local Play in CS requires setup. | High: unsuitable control or missing dependency looks like a dead end. | Inline recovery for the affected document, with a precise next action; keep input and draft on recoverable errors. |
| On a phone the viewport, inspector, navigation and playback compete for space. | High: key actions below or hidden behind panels. | Single dominant surface, one sheet at a time, persistent compact workspace navigation and document return. |
| Undo and export semantics differ across tools. | High: users may confuse a preview, a working copy and a written file. | Distinguish preview, draft and exported copy, and show unavailable actions honestly. |

### Methods and validation

- Borrow [Resolve's workflow pages](https://www.blackmagicdesign.com/products/davinciresolve), not its appearance: the workspace changes while the document remains. Use the existing Playground Workbench kit and Studio icons.
- Use [Nielsen's heuristics for complex applications](https://www.nngroup.com/articles/usability-heuristics-complex-applications/) for a walkthrough: visible document status, recognition over recall, predictable back/undo, error recovery, and progressive disclosure. Use a labeled primary action per surface, not a wall of icons. Icons alone are for familiar supporting actions with a tooltip and accessible name.
- Use [task-based prototype testing](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing) before broad migration. Ask a first-time user and an experienced creator to run neutral tasks without coaching. Record completion, wrong turns, rereads/reimports, elapsed time and what they thought was saved. Desktop and phone are separate observations. Benchmark current versus proposed; targets below are acceptance criteria, not measured outcomes.
- Apply [WCAG 2.2](https://www.w3.org/TR/WCAG22/): visible, unobscured focus; keyboard-accessible alternatives to canvas-only controls; single-pointer alternatives to nonessential drags; target minimums. Aim for 44 CSS px for primary touch controls, verify relevant AA criteria separately, and do not claim blanket conformance. Reduced motion, contrast and non-color state cues are part of the component contract.

## Target layout

```text
Desktop
┌ Asset Studio ── [Open assets]  [Library] ────── Local only ┐
├ Open documents: map.bsp ●   robot.mdl   footstep.wav       ┤
├ Inspect       Edit       Playtest*       Export            ┤
│ document/selection tools                     viewport tools│
│ ┌ Assets / Outliner ┐  Main content     ┌ Details        ┐ │
│ │ search + items    │  3D / canvas /    │ selected item  │ │
│ │ or docked library │  waveform / table │ next action    │ │
│ └───────────────────┘                   └────────────────┘ │
│   Optional contextual strip: frames / transport / resources │
└ Contextual status: draft · missing dependencies · progress ┘

Phone
┌ Studio    [Library]   [Open] ┐
│ ‹ source     document     ● │
│ Main content (full width)   │
│ Context tools        [⋯]    │
│ [Items] [Details] or strip  │
└ Inspect Edit Playtest* Export┘
  Library / Items / Details are mutually exclusive sheets.
```

`Playtest*` is available only for supported maps and compatible environments, with a concise setup or unavailable reason when relevant. Do not display a disabled Playtest tab across non-map documents. `Inspect / Edit / Export` are context, not requirements: read-only tools may offer Inspect plus export/extract actions; absent capabilities are not links. Existing format routes and hashes remain valid and route to the relevant workspace; they are not the target top-level information architecture.

- **Empty workspace:** one prominent Open assets action; Library entry visible without scrolling; examples grouped by task, not extensions. Desktop supports file drop as an alternative. Phone supports file picker and a clear per-file fallback when the browser lacks folder selection.
- **Library:** Open documents / Recent imports / Game folder; searchable stable rows with type, path and state. A supported individual asset opens in one selection. Existing drafts re-activate without decoding; new imports are clearly distinguished. Group directories and sidecars only where meaningful; no eager parsing of a whole mod. Distinct identical filenames remain distinct.
- **Document strip:** keep selection, viewport/zoom/playhead and draft state per document. Mark dirty with icon and text for assistive tech; close/replace dirty drafts only after an explicit choice. Show that documents are session-local until durable storage actually ships. Browser history stays useful for deep links, contextual Back returns to the exact source document/selection/focus.
- **Workbench:** common toolbar positions for selection, view, settings and overflow. Primary action follows the current task. Context actions appear next to a selected object or in Details, also reachable from Outliner and by keyboard. Use panels sized with resizers on wide screens; on phone a bottom sheet should not obscure focus or essential transport. Use an explicit gesture precedence: active edit or focus-pick, then click selection, then camera movement; drag/pan/pinch must never select or mutate on release.
- **Status and export:** show loading and cancellation where supported, missing dependencies and skipped paths with reasons, partial success and empty filtered lists. Preserve the active document on failure. Export clearly names the output and whether it is a copy, package or image. Show completion only when the export operation actually finishes. Respect local-only files and optional stock fetches.
- **Editing:** direct feedback while valid, one Undo per completed gesture or field edit, Escape cancels the gesture, and no global shortcut interception inside text or native dialogs. Explicit Apply remains appropriate for destructive transformations, not routine position preview. Preserve exact format limitations in context.

## Tool coverage and interaction contract

| Surface | Dominant content | Direct action and equivalent | Handoff and result |
| --- | --- | --- | --- |
| Maps / BSP | Viewport, Outliner, Details | Click/tap visible entity or use Outliner; frame selection; numeric position and angle as alternatives to manipulators. Camera Orbit/Fly/Walk and DOF stay distinct from edit state. | Inspect texture or sound and return to same camera/draft; map copy or clean PNG; lazy Xash Playtest of the active map, not an expansion of Walk emulation. |
| Map Workshop | Source geometry / selection | Choose a brush or face in viewport or list; expose available operations in Details and Undo. | Export source MAP; compile only when supported and explicitly requested. Do not imply BSP geometry editing by editing the entity lump. |
| Models | 3D viewport with animation strip | Surface pick to texture/UV; list alternative. Play/pause, scrub, choose skin and animation; bounds have numeric alternative. | Return from UV without resetting animation choice; export supported MDL copy, capture or source assets. |
| Sprites / Weapon HUD | Sprite canvas, frames or crop | Click frame filmstrip and scrub; HUD crop handles plus numeric rect. Sprite import list resolves referenced sheets from a folder. | Open linked sheet and return to the same HUD row and edit; export SPR, PNG, or weapon list as appropriate. |
| WAD textures | Texture grid and preview | Search and select a thumbnail; keyboard list and context details. | Copy selected texture into WAD draft, not entire library; return to its source. |
| Audio | Waveform | Seek, trim and fades directly; transport and numeric positions as alternatives. | Preserve no-loop replay behavior and current draft across modes; WAV export matches preview. |
| Skybox / Overview | Cube net / registered overhead image | Select face and rotate/replace via visible actions; Overview alignment has numeric controls and explicit settings status. | Open standalone, optionally link a map; return and export matching file sets. |
| Archives | Virtualized file tree and report | Filter, select and open one safe entry; show unsupported entries and reasons on demand. | Open in appropriate tool, retaining archive path, selection and scroll. |
| Demos / Video | Timeline and frame/playback area | Seek and select/adjust markers with keyboard or time fields; show replay compatibility separately from inspection. | Capture PNG/notes with current time; no promise of unsupported video editing. |

## Ordered implementation

1. **Find and resume a document.** Put Library next to Open assets; make Open documents an explicit filter using existing safe identity and activation for Maps, Models and Audio. Retain the existing footer shortcut and old entry points until equivalence is proven. Validate duplicate metadata, no file reads on resume, mobile and focus restoration. Do not fake library-wide open-document coverage: other tools remain under Recent until registered.
2. **Unify document/session contracts.** Add a typed registry of document IDs, status, selection, capabilities and activation. Migrate one tool at a time; make contextual Back restore identity, focus and scroll. Add dirty-close recovery, confirm replacement behavior and preserve legacy hash routes. Separate transient preview from Undo transactions. Persist only explicitly chosen local data after storage behavior and privacy are designed.
3. **Introduce the adaptive workspace shell.** Derive mode availability from document capabilities; move duplicate actions into the shared command bar only after parity tests. Use desktop docks and phone sheets with focused-item restoration, viewport-first layout and contextual import. Maintain the existing theme, light/dark support, pointer lock and runtime lazy loading.
4. **Migrate interaction families.** Maps and Models first (selection, inspector, camera and draft), then Sprites/HUD plus WAD, then Audio and Video/Demos, then environment and archives. For each family, require parity in the real entry route; protect playhead, selection and draft across handoffs. Remove former controls only with verified equivalent affordances.
5. **Unify Playtest and Export outcomes.** Surface exact prerequisites and progress; start Xash only on request, open the active map with applied changes where supported, and return to the same working copy on Escape. Make unrelated assets exportable with zero map dependencies. Do not migrate engine simulation behavior into the visual shell.
6. **Validate and release incrementally.** Conduct task walkthroughs with unaided users, record failures and adjust before removing paths. Check the exact CI commit and published route per slice. Roll back by reverting the slice; avoid changing asset formats, draft storage and navigation in one release.

### Release gates by journey

- New session: find the global import or Library without scrolling through a viewer. Open a standalone MDL, WAV or SPR without a MAP/BSP or runtime.
- Resume: a retained dirty MAP, model tab or audio file is reachable from another workspace via Library and selection; no second parse, false replacement prompt or lost draft. Duplicate name and metadata fixtures route correctly. Escape closes Library and returns focus to the actual launcher.
- Map: open a package, choose a BSP only if needed, select an entity, edit and undo, save a copy; cancel with draft intact. Check a compatible Playtest separately from editing.
- Model / sprite / audio: inspect UV, edit a HUD crop, or drag an audio fade; exercise keyboard/touch alternatives and preserve the source on Back. Verify actual exported bytes where applicable.
- Desktop `1440 × 900`, phone `390 × 844` and narrow `320 × 568`: no document overflow, no overlapped focus or primary targets, no unrequested file upload or decoding. Test keyboard, emulated touch and a physical Android pass before removing legacy paths; test Safari separately for platform-specific input and playback. Compare baseline and new time/steps and use blocked journeys as release blockers, not cosmetic scores.
