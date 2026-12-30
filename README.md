# Smart RTL Chat

[Open VSX](https://open-vsx.org/extension/AbdelrahmanMSalim/smart-rtl) · [GitHub](https://github.com/AbdElrahmanMSalim/smart-rtl) · [Changelog](https://github.com/AbdElrahmanMSalim/smart-rtl/blob/main/CHANGELOG.md) · [Report a problem](https://github.com/AbdElrahmanMSalim/smart-rtl/issues)

Makes Cursor's chat right-to-left only where it should be, paragraph by paragraph.

![The same Arabic reply streaming in twice: Cursor on its own lays out lines that open with an English word left-to-right, while Smart RTL Chat puts them on the right](https://raw.githubusercontent.com/AbdElrahmanMSalim/smart-rtl/main/media/demo.gif)

*A recreation of the Agents window using Cursor's own list styles and direction rule (3.36). The right side runs the extension's real script.*

- **Arabic, Persian or Hebrew paragraph or heading**: right-aligned and RTL, even inside an English reply.
- **English paragraph**: left-aligned, even inside an Arabic reply.
- **Lists and tables** go with most of their items, so all the bullets stay on one side. Each item still reads in its own direction.
- **English reply**: left exactly as Cursor draws it. Nothing is touched.
- **Code**, inline or in a block, is always left-to-right.
- **Questions** Cursor asks you (the ask-question card) turn RTL when the question is Arabic, in both the IDE chat and the Agents window, with the letters on the right and each option reading in its own direction.
- **Markdown files** in the Agents window's preview, paragraph by paragraph.
- **The prompt input** follows what you type.

Replies are re-judged while they stream, so a paragraph that opens with "OK" and continues in Arabic flips as soon as the Arabic arrives.

## Install

1. In Cursor, open the Extensions pane (<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd> on macOS, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd> on Windows and Linux), search for **Smart RTL Chat** and click **Install**. Or run this in a terminal:

   ```bash
   cursor --install-extension AbdelrahmanMSalim.smart-rtl
   ```

2. Accept the prompt to reload.
3. For the Agents window, quit Cursor completely and open it again.

[Custom UI Style](https://open-vsx.org/extension/subframe7536/custom-ui-style), which Smart RTL Chat depends on, is installed with it.

### From a .vsix file

Download the file from [Open VSX](https://open-vsx.org/extension/AbdelrahmanMSalim/smart-rtl) and install Custom UI Style first. Then run **Extensions: Install from VSIX...** from the Command Palette and choose the file.

### After a Cursor update

An update replaces Cursor's files and removes the script. Open an editor window (not only the Agents window), accept the prompt to apply it again, then quit and reopen Cursor. If no prompt appears, run **Smart RTL: Apply Settings and Reload**.

### Uninstall

Run **Smart RTL: Remove Injected Script** from the Command Palette, accept the reload, then uninstall the extension and restart Cursor.

## How it decides

The runtime counts the words in each paragraph, leaving out anything inside code, and turns the paragraph RTL once words in Arabic script (or Hebrew) make up at least `smartRtl.threshold` of them, which is 30% by default.

That differs from `dir="auto"`, which most chat apps use and which goes by the first letter only. Cursor's Agents window now does the same on its own, and takes a whole list's direction from its first item. `React هو مكتبة لبناء الواجهات` opens with an English word, so `dir="auto"` lays it out left-to-right. Counting words gets it right.

Set `smartRtl.mode` to `message` to judge the whole reply instead: a mostly Arabic reply then aligns right throughout, English lines included.

## Commands

| Command | What it does |
|---|---|
| **Smart RTL: Apply Settings and Reload** | Regenerates the injected script from your settings and reloads |
| **Smart RTL: Remove Injected Script** | Unregisters the script, which Custom UI Style strips on its next apply, and takes it out of the Agents window |

## Settings

| Setting | Default | |
|---|---|---|
| `smartRtl.mode` | `paragraph` | `paragraph` judges each paragraph on its own; `message` judges the whole reply |
| `smartRtl.threshold` | `0.3` | Share of words that must be RTL for a paragraph (or reply) to flip |
| `smartRtl.messageSelector` | Cursor, VS Code and Claude chat elements | What counts as one message. Only change it if a Cursor update renames something |

Changing any of them regenerates the script and asks to reload.

## How it gets into Cursor

Cursor has no API for changing its own interface, so the work is done by a small script loaded into Cursor's page:

- **Editor window**: [Custom UI Style](https://open-vsx.org/extension/subframe7536/custom-ui-style) patches Cursor's workbench files to load it.
- **Agents window** (Cursor 3.32 and later): this window loads a different page, which Custom UI Style doesn't touch. Smart RTL copies its script next to `molten/dist/renderer/index.html` in Cursor's install folder and adds one marked `<script>` tag.

If you'd rather nothing in Cursor's install folder is changed, use one of the options below instead.

## Without the extension

Both use files from this repository:

```bash
git clone https://github.com/AbdElrahmanMSalim/smart-rtl.git
```

- **One-off**: paste [`runtime/smartRtl.js`](https://github.com/AbdElrahmanMSalim/smart-rtl/blob/main/runtime/smartRtl.js) into **Developer: Toggle Developer Tools → Console**. It lasts until the window reloads. `__smartRtl.stop()` undoes it.
- **Launcher**: `node launcher/smart-rtl.mjs cursor --restart` relaunches Cursor with a DevTools port bound to `127.0.0.1` and injects the script into every window, without touching any of Cursor's files. Keep it running while you use Cursor. It also takes `vscode`, `antigravity` and `claude`. While the port is open, any program on your machine can control that window.

## Troubleshooting

**Nothing changed after installing.** Accept the reload prompt, then quit Cursor completely and open it again. If it still doesn't work, run **Smart RTL: Apply Settings and Reload** in an editor window and restart once more.

**Cursor says its installation "appears to be corrupt".** This can appear right after an update, because Custom UI Style changes Cursor's files after Cursor has read their checksums. Quit Cursor and open it again to clear it. Any extension that patches Cursor this way can cause it.

## Development

```bash
npm install
npm run build         # compile the extension
npm run test:runtime  # test the injected script against a jsdom page
npm run package       # produce a .vsix
```

`src/` is the extension: it reads your settings, generates the script and registers it. `runtime/smartRtl.js` is the script that runs inside Cursor's page.

## See also

[Composer Zoom](https://github.com/AbdElrahmanMSalim/composer-zoom) ([Open VSX](https://open-vsx.org/extension/AbdelrahmanMSalim/composer-zoom)) resizes Cursor's chat with a keyboard shortcut. The two work together.

## Credits

Started from [mrezadalaee/cursor-rtl-chat-fix](https://github.com/mrezadalaee/cursor-rtl-chat-fix), which forces the whole chat RTL. This extension decides from the text itself instead.

## License

[MIT](https://github.com/AbdElrahmanMSalim/smart-rtl/blob/main/LICENSE)
