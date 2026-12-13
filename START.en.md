# Get started with Sian

Free for personal and business use. Share the [official download link](https://github.com/Rockbell7777/Sian/releases/latest). [Source available license and contribution terms](LICENSE)

Open **Sian.exe** on Windows x64 with the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), .NET Framework 4.8 and Microsoft Edge. You can also run the standalone versioned EXE. If the dedicated window cannot start, try `.\Sian.exe open --edge` from the extracted folder in PowerShell. Choose **English** from the language menu at the bottom of the home screen. Click the Sian logo to return there. The setting persists for the same local library. [한국어 안내](START.ko.md)

## Try a layout

1. Choose **Try the travel journal**. Drag **Add a stop** to a new position. A dotted outline shows its previous location.
2. Double-click the button and leave a note about why it should move. Hold **Space** to compare with the original.
3. To pick text or an icon inside another element, hold **Alt** and click. Open **Keyboard shortcuts** with **Ctrl+/** to change **Select inner element** to **Ctrl+Click**.
4. Choose **Prepare review** to save a version. Move something else and prepare another review. Open **Library** and choose the project's version count to compare them.

Select the element name to see its parents, the top level and selectable children. **Ctrl+D** duplicates an element or annotation. Use **Ctrl+C**, then **Ctrl+V** for repeated copies within the current scene. Drag, resize or annotate each copy independently. A group is one visual copy without live behavior. Choose a smaller group if it contains more than 700 descendants. **Delete** removes a selected copy or drawing.

Use **Draw** for arrows, lines, curves, freehand strokes, rectangles and ellipses. Drag the middle handle to adjust a curve. Hold **Shift** to constrain angles or proportions. Click a stroke with the selection tool to edit its color and width. The review image includes these annotations.

## Open a screen from a coding session

Choose **Start with AI → Codex · Work · CLI** on Home, enter a screen name and click **Copy prompt**. Paste it in the conversation where you are developing the app. This provides the local path. Downloading Sian does not register it with your assistant. For an assistant with local execution access, you can also adapt this example.

```text
Read the Sian guide in PowerShell with & 'C:\Apps\Sian.exe' --guide.
Show the checkout error state from this project in Sian.
Prepare a local route or temporary HTML, then open it with --screen "Checkout error" --session shop --json.
Keep my original files intact. If you cannot run local tools, tell me which URL or file to open.
```

A screen name labels a snapshot. The assistant still needs to prepare the requested state. For chat apps without local access, follow **Chat** to share an image.

## Review your own app

- For a development server, leave the server running and paste its local URL into Sian. For example, use the address printed by your development command, including the port.
- For local files, choose **Open file** or drop an HTML file onto Home. Keep its local assets in the same folder or a subfolder. Only open trusted projects. Their scripts run in the preview.
- Use **Run** to reach a particular state, then **Save scene** to keep an editable copy. The preview allows same-origin local GET requests. Authentication, multiplayer connections and external services may be unavailable.
- To capture an existing local browser tab, load the bundled `web/tab` folder as an unpacked extension in Edge. On the tab you want to capture, use **Sian · Copy local scene**, choose **Copy scene**, then press **Ctrl+V** on Sian's home screen. You can also open a saved `.sian` file. The copy preserves the scene for editing. It cannot resume the session. Text and images outside the viewport may also be included. Hide private material before capturing or copying.

## Keep versions

Sian saves a local draft when a screen opens in Edit mode, even before your first change. Close the window and reopen the same session to resume the draft. **Prepare review** reuses an unchanged version. New versions are numbered across screens in a project. Screens on the same local server and port or HTML files in the same folder are grouped by default. On Home, choose **New project** and open a named screen, or **Add screen** to group files from different folders. Choose **Continue** for the saved draft or **Run source** to start from the current file or server. Use the thumbnails and screen names in version history to find a proposal and compare its linked implementation.

Use **Keep** on a version to protect it against deletion. Filter the library with the bookmark button to find it later. To delete that version or a group containing it, turn **Keep** off first. **Unlink** removes a shortcut and keeps the records.

**Library → Auto cleanup** is off by default. Set a retention period in days or a size limit in MB. Zero disables that limit. Review the list before confirming permanent deletion. Confirming deletes the listed versions immediately. Each new window in that session checks for expired versions, then removes the oldest eligible versions until the library fits. Drafts, restore backups, the latest and base versions per scene, the selected review, kept versions, linked proposals and results, and records from the last 24 hours stay protected. They can exceed the limit. The library reuses freed space, so its file size may stay the same.

The library shows the size of compressed scenes and images in this session. Use the menu beside a project or scene for a breakdown. Shared originals count once. Other data, backups and temporary files can make actual disk usage larger. Local data is not encrypted.

## Ask for feedback

**Prepare review → Chat → Copy as one image** puts your numbered layout and notes on the clipboard. Check the image for private details before pasting it. Mention what triggers a temporary message and how the layout should behave on smaller screens. Sian does not send the image or modify your project files.

The **CLI** request is for a coding assistant with access to your PC. An **MCP** client connected to the same session can read the selected review. Use **Revoke access** to stop future reads. Copies you already shared remain available to their recipients. Choosing **Keep** only affects deletion.
