---
name: diataxis-docs
description: Choose the right Diátaxis category, file location, and verification steps when creating, splitting, or revising documentation in HLDS.run Docs. Use for GoldSrc tutorials, guides, concepts, and API reference contributions.
---

# Write HLDS.run Docs with Diátaxis

First read the root `AGENTS.md` and the relevant sections of `src/content/docs/contributing.md`. Search existing articles and the sidebar before adding a page. Extend an existing page if it already serves the same reader and goal.

## Decide what the reader came to do

| Reader need | Write | Where it goes |
| --- | --- | --- |
| “Teach me by taking me through a first success.” | Tutorial: start from a known setup, follow one reliable exercise, and show what success looks like. | `src/content/docs/tutorials/<slug>.md` |
| “I have a real task and want to finish it.” | How-to guide: name the prerequisite and goal, give the shortest safe procedure, and show how to verify it. | `src/content/docs/guides/<slug>.md` |
| “Why does this work or behave this way?” | Explanation (Concepts): give a mental model, explain the trade-off, and show a small example or case study. | `src/content/docs/concepts/<slug>.md` |
| “What exactly does this API accept or guarantee?” | Reference: document the contract, version, parameters, return value, and important edge cases. | `src/content/docs/reference/` is generated for SDK symbols. Fix pinned inputs, the generator, or editorial overrides under `metadata/`, not generated symbol Markdown. Check the directory for maintained landing and catalog pages. |

Choose one primary purpose for each page. For example, “write your first HUD message” is a tutorial, “clear a HUD channel” is a guide, “why slot reuse affects delayed messages” is an explanation, and the `show_hudmessage` signature is reference. Link related pages instead of repeating their steps or contracts. Blog posts and interactive Tools serve different purposes; do not force them into the four categories. See the [Diátaxis framework](https://diataxis.fr/).

## Integrate a narrative page

- Write in English and use a descriptive slug, `title`, and `description`. Follow nearby Markdown or MDX conventions.
- Add an entry to the relevant section landing page and check the sidebar grouping in `src/reference-sidebar.ts`. Add applicable topics and one difficulty level in `src/lib/article-topics.mjs`: Beginner, Intermediate, or Advanced.
- Explain the decision a reader could get wrong, not code that merely repeats itself. Contrast the common mistake with the working approach when useful. Put a filename on a complete file example; do not label a fragment or console output as a source file.
- Link to pinned upstream code and credit the actual author or contributor when discussing a community project. State compatibility only as far as the evidence supports it. Keep examples relevant to GoldSrc and label mod-specific behavior.
- Include a useful original diagram or an explanatory screenshot for a new narrative article, with descriptive alt text when applicable. Avoid screenshots that only show a successful compile. Distinguish an expected result from a captured result.
- Use internal links that work under the site's `/docs/` base. Compile a runnable Pawn example with the appropriate pinned AMX Mod X build where feasible. Report what you actually checked: source inspection, compilation, page rendering, and an in-game run are different kinds of evidence. Run the repository build and link checks as directed in `AGENTS.md`.
