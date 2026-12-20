---
title: Contributing
description: Report a documentation problem, suggest an improvement, or send a fix to HLDS.run Docs.
---

## Choose how to contribute

- **Report a documentation problem.** Open the [issue chooser](https://github.com/hlds-run/docs/issues/new/choose) and pick **Documentation correction** for a typo, unclear step, broken link, or inaccurate API entry. A page URL and a short description are enough to start; add the SDK version and an upstream source when they matter.
- **Report a site or tooling bug.** Choose **Bug report** for behavior you can reproduce. Include what you expected and what actually happened.
- **Suggest an improvement.** Check [existing issues](https://github.com/hlds-run/docs/issues) and the [roadmap](https://github.com/hlds-run/docs/issues/3), then choose **Feature request**. Describe the reader's problem even if you don't have a solution.
- **Send a fix.** For a small correction, use the page's **Edit page** link where available. For larger changes, fork the repo, work on a branch, and open a pull request. The [PR template](https://github.com/hlds-run/docs/blob/main/.github/PULL_REQUEST_TEMPLATE.md) asks what changed, why it helps, and how you checked it. Say what you couldn't test; screenshots and pinned source links help when relevant.

## Commit messages

This project follows [Conventional Commits](https://www.conventionalcommits.org/).
All commit messages must be written in English.

Format:

```
<type>(<optional scope>): <description>

[optional body]

[optional footer(s)]
```

Allowed types:

| Type       | Use for                                              |
| :--------- | :--------------------------------------------------- |
| `feat`     | A new feature                                        |
| `fix`      | A bug fix                                            |
| `docs`     | Documentation changes only                           |
| `style`    | Formatting, whitespace, missing semicolons, etc.      |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf`     | Performance improvements                             |
| `test`     | Adding or updating tests                             |
| `build`    | Build system or dependency changes                   |
| `ci`       | CI configuration changes                             |
| `chore`    | Maintenance tasks that do not touch source or tests   |
| `revert`   | Reverting a previous commit                          |

Rules:

- Write the description in the imperative mood: `add`, not `added` or `adds`.
- Start the description with a lowercase letter and do not end it with a period.
- Keep the subject line short (72 characters or fewer).
- Mark breaking changes with `!` after the type or scope and describe them in a
  `BREAKING CHANGE:` footer.

Examples:

```
feat: add search to the documentation sidebar
fix: correct broken link in the getting started guide
docs: document the deployment process
chore: bump starlight to 0.43.2
feat(config)!: rename the site title option

BREAKING CHANGE: `title` is now `siteTitle`.
```

## Language

Use English for first-party code, identifiers, comments, documentation, branch
names, commit messages, and GitHub issue and pull request titles and descriptions.

Before submitting an issue or pull request, check that its title and explanation
are in English. You can quote an untranslated error, log, or upstream identifier
when needed to reproduce a problem; explain it in English instead of altering
the original evidence.

## Development

Use Node.js 24 and initialize SDK submodules before installing dependencies or
running the build. After switching branches or pulling an SDK revision update,
run the submodule command again.

```sh
git submodule update --init --depth 1 --jobs 6
npm ci
```

Run `node --test scripts/*.test.mjs` after parser or manifest changes.
See the [SDK snapshot instructions](https://github.com/hlds-run/docs/blob/main/sdk/README.md) for adding versions, reviewing
licenses, and handling release-only files and mirrors.

| Command           | Action                                           |
| :---------------- | :----------------------------------------------- |
| `npm install`     | Installs dependencies                            |
| `npm run dev`     | Starts the local dev server at `localhost:4321`  |
| `npm run build`   | Builds the production site to `./dist/`          |
| `npm run build:book` | Builds the site and exports the offline PDF to `./dist/downloads/` |
| `npm run book`    | Exports the PDF from an existing `./dist/` build  |
| `npm run preview` | Previews the build locally before deploying      |

Use Node.js 24 to run the same production build as the pull request check:

```sh
npm ci
npm run build
```

The validation job reports a failed dependency installation or build as a failed check.

## Code examples

Use `title="example.sma"` in the opening fence to show a filename or path.
Highlight lines with `{2,4-6}`, or add a note with `note="4-6: Explain this range."`.
Repeat `note` for separate ranges. Count lines from the start of the snippet,
including blank lines. Hover over the highlighted code or open **Line notes**
to read the explanation.

## Examples and counterexamples

When a tempting shortcut can fail, pair a clearly labeled “Don't” case with a working alternative. State the observable failure and why it happens. Keep incorrect code short and visibly marked as not runnable when appropriate; do not make a misleading snippet look like a supported recipe. Use a table or diagram when that communicates the contrast better.

Credit community authors and contributors by name next to their sources. Explain which verified design choice readers can learn from instead of making unsupported claims about who invented it first.

## Illustrations

Give every new narrative article at least one explanatory visual. Prefer a diagram for a relationship, calculation, or sequence, and a real screenshot when readers need to recognize a UI state, diagnose an error, or compare a game result. Use several visuals only if they explain different things. Include descriptive alternative text or an accessible diagram title, and do not present a diagram as a captured game result. Do not add a compiler screenshot just to show that a sample built; report that check in the pull request instead.

Choose a Mermaid diagram by the question it answers, not by the shape
you usually draw:

- Use a [timeline](https://mermaid.js.org/syntax/timeline.html) for dates or
  ordered milestones. It shows order, not elapsed time or project ancestry.
- Use a [sequence diagram](https://mermaid.js.org/syntax/sequenceDiagram.html)
  for calls, responses, and asynchronous handoffs between named participants.
- Use a [state diagram](https://mermaid.js.org/syntax/stateDiagram.html) for
  allowed transitions, naming the event on each arrow.
- Keep a [flowchart](https://mermaid.js.org/syntax/flowchart.html) for decision
  trees, competing paths, or dependencies that do not imply time order.

Keep labels short, supply an `accTitle` and an `accDescr` when useful, and
explain the takeaway in prose so it survives without JavaScript. Check the
rendered result in both themes and on a narrow screen, including the zoom view.

## Offline book

GitHub Pages publishes the book when the repository Actions variable
`PUBLISH_DOCS_BOOK` is set to `true`. Edit the variable under **Settings →
Secrets and variables → Actions → Variables**, then run **Deploy to GitHub
Pages** from the Actions tab. Set the variable to `false` or remove it and run
the workflow again to remove the PDF and the Download book link.

`npm run build:book` remains available for local previews. It generates the API
reference, builds Astro once, exports `dist/downloads/hlds-run-docs.pdf`, then
checks links. Install Chromium first with `npx playwright install chromium`.
The plain `npm run build` skips the PDF and omits the download link.

## Page discussions

Guides, API reference pages, and source pages each have their own discussion.
The widget loads as readers approach the discussion section. It uses the General category in this
repository's GitHub Discussions, with strict matching against the topic.

The default topic is `docs/<page-slug>`, which
keeps discussions attached across deployments and domain changes. When moving a
page, preserve its topic with `discussion: docs/<previous-slug>` in frontmatter.
The existing Guides overview uses `docs/guides`.

The repository needs GitHub Discussions and the giscus GitHub App. Readers can
browse comments without signing in. Posting and reactions require a GitHub
account and giscus authorization. Moderators manage threads on GitHub. The
discussion link remains available when the widget is blocked.
