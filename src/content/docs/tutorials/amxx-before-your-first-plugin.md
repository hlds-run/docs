---
title: Get ready to write your first AMX Mod X plugin
description: Save a real .sma file in a plain text editor and choose between a browser check and a local build.
sidebar:
  order: 0
---

You don't need to install VS Code to start. A plain text editor such as Notepad on Windows is enough to write the source. Pick a path based on what you want to check:

| Your goal | What you need | What you'll see |
| --- | --- | --- |
| Try a few lines of Pawn without installing anything. | A browser and [Spider in AMX Mod X mode](../../guides/amxx-spider-online-compiler/). | A compiler log and, on success, a Download button. It does not run the plugin, and its compiler is older than the one in these tutorials. |
| Build and run the first lesson. | A plain text editor, the AMX Mod X compiler and includes, and a private test server. | A compiled `.amxx` file and the plugin's reply in game. The [first plugin lesson](../amxx-first-plugin/) links the matching compiler package and walks you through both checks. |

## Save a source file in Windows Notepad

1. Open Notepad. Create a blank file or paste the code from [the first plugin lesson](../amxx-first-plugin/). Do not use a word processor or save as rich text.
2. Choose **File → Save As**. Under **Save as type**, select **All files**. Enter `announce_ready.sma` as the file name. Use UTF-8 if the dialog offers an encoding choice. The next lesson shows where this file goes in the compiler's scripting folder.
3. In Windows 11 File Explorer, use **View → Show → File name extensions**. In Windows 10, check **File name extensions** on the **View** tab. See [Microsoft's File Explorer help](https://support.microsoft.com/en-gb/windows/experience/fileexplorer/file-explorer-in-windows).

Check the full name before building:

~~~text
announce_ready.sma      correct: Pawn source
announce_ready.sma.txt  wrong: Notepad added .txt
~~~

If you see the second name, save again as **All files**, or rename the plain text file and remove only the final `.txt`. Don't rename an already compiled file to change what it is: `.sma` is the editable source and `.amxx` is the compiler output.

On Linux, use any plain text editor. On macOS, if using TextEdit, choose [Format → Make Plain Text](https://support.apple.com/guide/textedit/txtee6663a0e/mac) first and check it did not append `.txt`. Writing source anywhere doesn't mean the pinned compiler runs natively on that system. Use a supported Windows or Linux environment for the local build.

## Try the documentation search

Select **Search** in the site header and type `plugin_init`. In **Search in**, choose **AMX Mod X** if you only want that API. You can also [open the full search for plugin_init](../../search/?q=plugin_init&scope=sdk%2Famxx) with the query and scope filled in. In the results, open [`plugin_init` in the API Reference](../../reference/amxx/amxmodx/plugin_init/) and look for when AMX Mod X calls it.

![Search results for plugin_init, with the AMX Mod X forward displayed as a result](https://github.com/user-attachments/assets/b1ff4902-7cac-4c33-b6ca-fb5e3acb4e0d)

*Expected result: a result named plugin_init, marked Forward and AMX Mod X.*

Search for the exact symbol when you know its name. If you only know what you want to do, try a short phrase and start with **All documentation** to see explanations and guides too. The full search page keeps the query in the URL, so you can bookmark or share it.

Start [the first plugin lesson](../amxx-first-plugin/) when the file name is correct. Add [VS Code](../amxx-vscode-workflow/) later, once you know what a successful compile and game check look like.
