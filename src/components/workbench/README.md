# Workbench UI

Import `workbench.css` and add `wb-kit` to the outer element. The kit uses
Starlight’s theme variables and keeps 44 px controls for coarse pointers.
Use `wb-panel`, `wb-tab-bar`, and `wb-compact-control` for panel and toolbar
chrome. A busy `wb-build-action` swaps its `wb-build-label` for the
`wb-build-spinner` without resizing the button.

`WorkbenchTab.vue` renders a tab with `selected` and `controls` props. Give
the tab an ID and label its `tabpanel` with that ID. A renderer owns its
active state and focus; `nextTabIndex` handles wrapping arrows, Home/End,
and RTL. Pass only enabled tabs in rendered order. This same markup can be
rendered by Vue or server-rendered in Astro and wired by a page script.
Use `WorkbenchDownload.vue` for downloads with a labeled icon and a
hover/focus label. Set `href` only when there is an artifact.

Keep source, compiler state, resize logic, and language-specific layout
out of the kit. Pawn Playground and Go to AMXX Lab are the usage examples.
