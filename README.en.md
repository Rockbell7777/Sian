# Sian · 시안

[한국어](README.md) · **[Download for Windows x64](https://github.com/Rockbell7777/Sian/releases/latest)** · [Getting started](START.en.md) · [Changelog](CHANGELOG.md)

**“Let’s keep B’s layout and put the button where it is in A.”**

Sian is a Windows app for comparing local web designs. Open the original and several alternatives side by side. Move a real button, rewrite its label and change its color on an **editable HTML and CSS copy**. Send the versions you picked and your notes to the AI chat you already use. Your source files stay intact.

![An inventory comparison with the original, a base design and two references](docs/comparison-en.png)

[Sample HTML screens](docs/CHECKOUT.en.md) · [Illustrated checkout tutorial (Korean)](docs/tutorial-ko.png) · [Feature comparison and sources (Korean)](docs/COMPARE.ko.md)

## Try it in three steps

1. Under **Assets** on the release page, download `Sian-<version>-win-x64.zip`. Unzip it and run **Sian.exe**. You’ll need Windows x64, Microsoft Edge, the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and .NET Framework 4.8.
2. Choose **Try the travel journal**, drop a local HTML file on Home or enter a local URL such as `http://localhost:5173`. To keep a hard-to-reproduce popup, save the scene while the page is running.
3. In **Edit**, drag an element or press **Ctrl+D** to duplicate it. Double-click text to edit the wording and style. Press **C** to leave a note and hold **Space** to see the original.

This guide covers **1.5.0**. If the latest ZIP is older, run the current source on Windows with Node.js 24 using `npm.cmd ci` and `npm.cmd start`. Sian backs up an older library before upgrading it on first use. Keep older executables away from the upgraded library.

![A copy of Add a stop next to the day picker, with an arrow and a note explaining the change](docs/editor-en.png)

## Decide what to keep

> Give me three ways to recover from a declined card. Keep the order details the same. Open the options in Sian and leave the source unchanged.

- **Collect designs.** On Home, open **Design brief**, enter the common requirements and add one direction per line. Paste it into a coding chat that can run local commands. Your assistant creates the HTML files and opens them in Sian. You can also drop several HTML files on Home. A set holds **2–12 screens**, including the original.
- **Compare and edit.** Start in **Grid**. In **Pair**, keep one screen on the left and use **← →** to switch the other. Each design has its own draft and version history. **Push nearby** moves overlapping siblings when there’s room.
- **Prepare a review.** Pick a base and any references, then note what to keep from each. Choose **Prepare review** on the comparison screen. These versions and notes stay fixed while you make more edits. Resume a set under **My projects → Compare**.

| Where you work | What to share |
|---|---|
| ChatGPT or another chat that accepts images | Use **Chat → Copy as one image** and paste the layouts and notes. |
| A coding assistant with local command access | Use **CLI → Copy command** to request the selected versions. |
| A desktop app with local MCP support | Set up **Connect AI** and paste the request from the **MCP** tab. |

Sian doesn’t monitor your conversations or send messages. Ask your coding assistant to create alternatives and implement the agreed design. Use **Add implementation** to link the resulting HTML to the base you reviewed.

## Scope and terms

- Sian supports local HTML with assets in its folder or subfolders and same-origin GET requests to local development servers. A saved scene is an editable snapshot. It can’t replay a login or game, or select individual objects drawn inside a canvas.
- Only open trusted pages. Scripts run during preview and capture. Scenes and notes are stored locally without encryption. Check for private information before sharing.
- [Source available](LICENSE) and free for personal and business use. You can build, modify, fork on GitHub and submit pull requests. Separate redistribution and sale require prior permission.

[AI setup (Korean)](docs/CONNECT.ko.md) · [Build and test (Korean)](docs/BUILD.ko.md)
