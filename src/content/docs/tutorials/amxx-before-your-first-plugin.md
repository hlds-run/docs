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

Use **Notepad**, the app that comes with Windows. You do not need Word, WordPad, or any special editor for this step.

1. Open **Start**, type **Notepad**, and open the app. Copy the code from [the first plugin lesson](../amxx-first-plugin/#write-and-compile-the-plugin) and paste it into Notepad.
2. In Notepad, choose **File → Save as**. Pick a folder you can find again, such as **Documents**. If you have already unpacked AMX Mod X, you can save directly in its `addons/amxmodx/scripting` folder.
3. In the save window, set **Save as type** to **All files (`*.*`)**, not **Text documents (`*.txt`)**. In **File name**, type `announce_ready.sma`. Leave **Encoding** on **UTF-8** if you see that setting, then click **Save**.

[![Notepad Save as dialog on Windows 11 with the File name field marked and the Save as type dropdown immediately below it](https://www.digitalcitizen.life/wp-content/uploads/2023/03/win11_notepad-22.png)](https://www.digitalcitizen.life/wp-content/uploads/2023/03/win11_notepad-22.png)

*In the [Windows 11 Notepad screenshot](https://www.digitalcitizen.life/notepad-windows-11/), look at the field marked **2** and the dropdown right below it. The screenshot shows the default text-file setting. For this lesson, enter **announce_ready.sma** at **2** and choose **All files** below it before clicking **Save**.*

### Check that Windows did not add .txt

Open the folder in **File Explorer** and turn on full file names. On Windows 11, choose **View → Show → File name extensions**. On Windows 10, open **View** and tick **File name extensions**. That option only shows the end of each file name; it does not change any files.

[![Windows 11 File Explorer with View, Show and File name extensions highlighted](https://support.microsoft.com/en-us/windows/media/filenameextensions.png)](https://support.microsoft.com/en-us/windows/media/filenameextensions.png)

*Where to find the switch in Windows 11. [Screenshot and steps from Microsoft](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/common-file-name-extensions-in-windows).*

~~~text
announce_ready.sma      correct
announce_ready.sma.txt  Windows saved it as a .txt file
~~~

If you see `.sma.txt`, go back to Notepad and save again with **All files** selected. The next lesson shows where to put your `.sma` and how to compile it into a separate `.amxx` file.

On Linux, use any plain text editor. On macOS, if using TextEdit, choose [Format → Make Plain Text](https://support.apple.com/guide/textedit/txtee6663a0e/mac) first and check it did not append `.txt`. Writing source anywhere doesn't mean the pinned compiler runs natively on that system. Use a supported Windows or Linux environment for the local build.

## Try the documentation search

Select **Search** in the site header and type `plugin_init`. In **Search in**, choose **AMX Mod X** if you only want that API. You can also [open the full search for plugin_init](../../search/?q=plugin_init&scope=sdk%2Famxx) with the query and scope filled in. In the results, open [`plugin_init` in the API Reference](../../reference/amxx/amxmodx/plugin_init/) and look for when AMX Mod X calls it.

![Search results for plugin_init, with the AMX Mod X forward displayed as a result](https://github.com/user-attachments/assets/b1ff4902-7cac-4c33-b6ca-fb5e3acb4e0d)

*Expected result: a result named plugin_init, marked Forward and AMX Mod X.*

Search for the exact symbol when you know its name. If you only know what you want to do, try a short phrase and start with **All documentation** to see explanations and guides too. The full search page keeps the query in the URL, so you can bookmark or share it.

Start [the first plugin lesson](../amxx-first-plugin/) when the file name is correct. Add [VS Code](../amxx-vscode-workflow/) later, once you know what a successful compile and game check look like.
