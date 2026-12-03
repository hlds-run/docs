---
title: Develop AMX Mod X plugins with an AI assistant
description: Use focused Markdown context and the real AMX Mod X compiler, even without an IDE.
---

An AI assistant can draft a Pawn file, explain a legacy plugin, or propose a small change from a terminal or chat. You don't need an IDE for that workflow. You still need the same three things as in [the first plugin tutorial](../../tutorials/amxx-first-plugin/): source, the target AMX Mod X compiler and includes, and a test server. An answer that reads well is not evidence that a plugin builds or behaves correctly.

## Give the model the smallest useful part of the docs

| What you're doing | What to provide |
| --- | --- |
| Asking about a particular native, forward, or tutorial | Open **Page actions** on its page. **Copy page** copies the article as Markdown; **View as Markdown** opens a shareable text URL. For example, [the first plugin lesson as Markdown](https://hlds-run.github.io/docs/tutorials/amxx-first-plugin/index.md). This strips away site navigation while retaining the article and its links. |
| Asking the model to find the right docs | Start with [llms.txt](https://hlds-run.github.io/docs/llms.txt), a plain-text index of the documentation. Let the model fetch the relevant pages or paste them yourself if it cannot open links. |
| Comparing many pages or indexing the docs locally | [llms-full.txt](https://hlds-run.github.io/docs/llms-full.txt) combines the exported documentation. Use it when your tool can search or chunk a large text file. For one task, a few relevant pages usually make a better prompt. |

## Ask for a change you can check

Start with a small behavior, not a request to rewrite the whole plugin. Give the assistant the target AMX Mod X version, the relevant source, the modules you actually have, and what you expect to see. For example:

~~~text
Target: Counter-Strike 1.6 with AMX Mod X 1.10.0.5490.
Keep this plugin's existing behavior; change only the console message.
Use the attached documentation for APIs. Flag any API you cannot verify.
Return a small diff, the compile command, and two test cases.
~~~

1. Review the diff before applying it. Check any suggested native or forward in the [AMX Mod X API Reference](../../reference/amxx/). AMXX Pawn, upstream Pawn, and SourcePawn do not have interchangeable compilers or libraries.
2. Compile the exact files with your target `amxxpc` and includes. If there is an error, provide the exact compiler output instead of asking the model to guess.
3. Run the new `.amxx` on a private test server. Check both the expected behavior and one failure case, such as a missing argument or a player who reconnects before a delayed callback completes.

:::caution[Keep secrets and live servers out of the loop]
Share only the source and logs needed for the task. Remove database credentials, tokens, server passwords, and unnecessary player data. Don't let a generated change deploy automatically to a live server before you review and test it.
:::

Use [VS Code](../../tutorials/amxx-vscode-workflow/) if you want navigation and a one-command build, or keep the same checks in a terminal. See [how AMX Mod X tooling evolved](../amxx-tooling-history/) for where these approaches fit.
