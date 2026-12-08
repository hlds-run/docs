---
title: Preview safe Pawn lint fixes in Playground
description: See what the Pawn linter would change, apply a verified redundant-tag fix, and undo it in one step.
---

Use the preview when you want to inspect a lint fix before changing your source. The first supported fix removes a repeated cast to the same named tag. The linter can report other findings without offering an automatic edit.

## Preview a redundant cast

Open this file with **Open in Playground**. The example uses one standalone file and the default **AMX Mod X 1.10.0.5490** compiler. It does not need a server or any includes.

```pawn playground title="repeated_tag_cast.sma"
#pragma semicolon 1

enum Badge:BadgeCount { FirstBadge };

public badge_value(value)
{
    return _:Badge: Badge:value;
}
```

1. Press **F1** and choose **Preview Safe Lint Fixes**.
2. Compare **Before** and **After**. The preview removes the second `Badge:`; the first cast, the space, and the outer `_:` stay in place. At this point nothing in the editor has changed.
3. Pick **Apply lint fixes** or **Cancel**. After applying, one Undo in the editor restores the original.

The resulting line is `return _:Badge: value;`. Spaces and tabs between two casts on the same line are preserved; the preview does not remove a cast across a comment or line break. With these compiler settings, the before and after examples produce identical `.amxx` files.

## When Playground leaves the file alone

- Keep **Repeated tag cast** enabled in **Lint settings**. Turning the rule off or suppressing a finding also prevents its fix.
- The preview is limited to one standalone `.sma` entry with the stock compiler above. Includes, macros, extra compiler defines, and comparison builds are outside its scope; they can change what a token means.
- If the editor or compiler settings change after you open a preview, open it again instead of applying an old diff.

See the [repeated cast rule](../../reference/pawn-lint/#tags.repeated-cast) for the diagnostic, or [check missing format arguments](../amxx-check-format-arguments-in-playground/) for a finding you fix by hand.
