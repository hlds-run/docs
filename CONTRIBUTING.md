# Contributing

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

Everything stored in this repository is in English: commit messages, branch
names, code, identifiers, comments, documentation, issues, and pull requests.
Do not add content written in other languages.

## Development

Use Node.js 24 and initialize SDK submodules before installing dependencies or
running the build. After switching branches or pulling an SDK revision update,
run the submodule command again.

```sh
git submodule update --init --depth 1 --jobs 6
npm ci
```

Run `node --test scripts/*.test.mjs` after parser or manifest changes.
See the [SDK snapshot instructions](sdk/README.md) for adding versions, reviewing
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
