# Changelog

## 0.3.2

- Markdown files opened in the Agents window's preview now go right-to-left paragraph by paragraph, like chat replies. The preview is a ProseMirror editor, which redraws any paragraph whose attributes change, so editors used to be judged and marked only as a whole. Paragraphs, headings and lists inside an editor are now styled from a generated stylesheet that addresses each one by its position, and the editor's own content is never touched. The prompt input benefits the same way
- Bullets in right-to-left lists inside that editor now sit on the right. Cursor draws them itself, pinned to the left edge, so they used to land on top of the item's first word
- Bullets in the Agents window's replies no longer land inside the first word when an Arabic item opens with an English one, such as "CodeRabbit: ...". An item written in the other language than its list now keeps its bullet, and all of its paragraphs, on the list's side

## 0.3.1

- Questions in the Agents window's step-by-step tray ("Questions", "1 of 3") now turn right-to-left when the question is Arabic, with each answer reading in its own direction
- Direction is now decided by counting words, not letters. A long identifier such as `verifyWebhookSignature` used to outweigh the short Arabic words around it, leaving an Arabic sentence left-to-right; it now counts as one word. `smartRtl.threshold` keeps its default of `0.3`

## 0.3.0

- Works in Cursor 3.32's Agents window. That window is drawn by a separate renderer, "molten", whose page Custom UI Style does not patch, so nothing reached it. Smart RTL now copies its script next to molten's `index.html` and adds one marked `<script>` tag to it. A Cursor update replaces the page; Smart RTL puts the tag back the next time it starts and asks for a restart
- The Agents window's replies, your own message bubbles and its ask-question cards are recognised
- **Smart RTL: Remove Injected Script** and uninstalling both take the tag and the script back out of the Agents window

## 0.2.2

- Cursor's ask-question card now turns right-to-left for Arabic questions. It is not markdown, so nothing reached it before. Each question is judged by its own label, so an Arabic question with English options such as "React" and "Vue" still lays out from the right, and each option reads in its own direction. Cursor's left-side margins on the card are mirrored, and the English "Other..." placeholder no longer prints as "...Other"

## 0.2.1

- Fixed Custom UI Style asking "Configuration changed, apply now?" on every start when Composer Zoom is also installed. Both extensions moved their own import to the end of `custom-ui-style.external.imports` each time they started, so each undid the other and rewrote the setting. Smart RTL now leaves its entry where it already is

## 0.2.0

- Direction is now decided per paragraph by default. An Arabic paragraph inside an English reply goes right, and an English one inside an Arabic reply goes left. Previously the reply was judged as a whole, so a short Arabic paragraph in a long English reply stayed left. The old behaviour is still available as `"smartRtl.mode": "message"`
- Lists and tables go with most of their items rather than with the paragraph threshold, so bullets and columns stay on one side. Items are counted, not letters: an Arabic item full of English terms like `await` and `request` still counts as Arabic
- A message added in one piece, rather than streamed into an existing element, is now picked up
- A generic wrapper around a whole conversation can no longer be taken for a single message

## 0.1.0

Initial release.

- Decides direction per message from its prose, with code left out: Arabic, Persian or Hebrew replies turn right-to-left, English replies are not touched
- Inside an RTL reply, each paragraph, heading, list item and table cell reads in its own direction while staying right-aligned, and lists keep every bullet on one side
- Code blocks and inline code stay left-to-right
- Re-judges replies while they stream, and the prompt input as you type
- Covers Cursor's classic chat and the Cursor 3 Agents window, with a generic fallback for chats it does not name
- Configurable threshold and message selector
- Delegates workbench injection to Custom UI Style rather than patching Cursor directly
- Also ships a standalone launcher that injects through a local DevTools port, for setups without Custom UI Style
