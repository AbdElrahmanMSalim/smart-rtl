// Runtime half of the Smart RTL extension.
//
// Custom UI Style injects this file into Cursor's workbench, where, unlike the
// extension host, it can see the chat DOM. It can also be pasted into the
// DevTools console on its own, or injected by launcher/smart-rtl.mjs.
//
// Direction comes from the share of Arabic, Persian or Hebrew letters in the
// prose, with code left out, rather than from the first letter the way
// `dir="auto"` decides. "React هو مكتبة…" is Arabic even though it opens with
// an English word. A message with no RTL letters at all is never touched.
//
// Two modes:
//   - paragraph (default): every paragraph and heading is judged and aligned
//     on its own, so an Arabic paragraph in an English reply goes right and an
//     English one in an Arabic reply goes left. List items and table cells read
//     in their own direction but stay aligned with their list or table, so
//     bullets never jump from side to side.
//   - message: the whole reply turns RTL once it is mostly RTL. Paragraphs
//     still read in their own direction, but all of them align right.
//
// The extension writes a `window.__smartRtlConfig` assignment above this code.
// Everything lives inside an IIFE because Custom UI Style concatenates every
// injected `.js` import into one shared module scope, where top-level names
// would collide. That is also why this file opens and closes with a semicolon:
// an unterminated statement in a neighbouring import would otherwise swallow
// the IIFE as a function call.

;(function () {
  'use strict'

  // One match is one message. When matches nest, the outermost wins, so the
  // sections of a single answer are judged together rather than one by one.
  const DEFAULTS = {
    threshold: 0.3,
    mode: 'paragraph',
    messageSelector: [
      // Cursor: replies, the user's own bubbles, and the prompt input
      '.anysphere-markdown-container-root',
      '.markdown-root',
      '.ui-agent-transcript-human-bubble',
      '.composer-human-message',
      // Cursor 3.32's Agents window
      '.ui-markdown',
      '[data-agent-transcript-human-bubble]',
      '.aislash-editor-input-readonly',
      '.aislash-editor-input',
      '.ProseMirror',
      // VS Code and Antigravity chat
      '.interactive-item-container .rendered-markdown',
      '.chat-markdown-part',
      // Claude Desktop
      '.font-claude-response .standard-markdown',
      '.font-claude-response .progressive-markdown',
      '[data-testid="user-message"]',
    ].join(', '),
  }

  // For chats nothing above names. Innermost wins here instead, so a wrapper
  // around the whole conversation can never become a single "message" and
  // flip every reply because one of them is Arabic.
  const GENERIC_SELECTOR = '[class*="markdown"], [class*="prose"], [contenteditable="true"]'

  const BLOCK_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, dt, dd, summary, figcaption'
  const MODES = ['paragraph', 'message']
  const CONTAINER_SELECTOR = 'ul, ol, table'
  const CODE_SELECTOR =
    'pre, code, kbd, samp, .monaco-editor, .cm-editor, .composer-message-codeblock, [class*="code-block"], [class*="codeblock"]'
  // The editor and terminal mutate constantly and never hold chat prose.
  const NEVER_SELECTOR = '.monaco-editor, .xterm, pre, code'

  // Cursor's ask-question card. Not markdown: a question is a flex column of
  // divs and spans, its label a flex row of number and text, each option a flex
  // row of letter button and label. A question is judged as one unit by its
  // label, the way a reader would, so an Arabic question with English options
  // like "React" and "Vue" still lays out right-to-left.
  const CLASSIC_QUESTION_SELECTOR = '.composer-questionnaire-toolbar-question'
  const QUESTION_LABEL_SELECTOR = '.composer-questionnaire-toolbar-question-label'
  // The Agents window's card has no class names to go by, only ARIA: the
  // question names its label through aria-labelledby, and each option is a
  // radio, checkbox or listbox option.
  // The Agents window's tray asks one question per step: `.ui-tray-step`, its
  // text in `.ui-tray-step__title`, each answer in `.ui-tray-option__label`.
  const QUESTION_SELECTOR = `${CLASSIC_QUESTION_SELECTOR}, [data-question-id], .ui-tray-step`
  const OPTION_LABEL_SELECTOR =
    '.composer-questionnaire-toolbar-option-label, .ui-tray-option__label, [data-question-id] :is([role="radio"], [role="checkbox"], [role="option"])'

  const EDITABLE_SELECTOR = '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'

  const STYLE_ELEMENT_ID = 'smart-rtl-style'
  const EDITOR_STYLE_ELEMENT_ID = 'smart-rtl-editor-style'
  const EDITOR_ATTR = 'data-srtl-editor'
  const ATTR = 'data-srtl'

  // A word is letters and digits, joined across `.`, `-` and `'` so that
  // `origins.js` or `don't` stay one word. Counting words rather than letters
  // keeps a long identifier like `verifyWebhookSignature` from outweighing the
  // Arabic sentence around it.
  const WORD = /[\p{L}\p{M}\p{N}_]+(?:[.'\-][\p{L}\p{M}\p{N}_]+)*/gu
  const HAS_LETTER = /\p{L}/u
  const HAS_RTL_LETTER = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u

  const readConfig = () => {
    const raw = window.__smartRtlConfig || {}
    const threshold =
      typeof raw.threshold === 'number' && raw.threshold > 0 && raw.threshold <= 1
        ? raw.threshold
        : DEFAULTS.threshold
    const messageSelector =
      typeof raw.messageSelector === 'string' && raw.messageSelector.trim()
        ? raw.messageSelector.trim()
        : DEFAULTS.messageSelector
    const mode = MODES.includes(raw.mode) ? raw.mode : DEFAULTS.mode
    return { threshold, mode, messageSelector }
  }

  // Attributes, not inline styles, so one stylesheet does the work and removing
  // it plus the attributes restores Cursor exactly as it was.
  //
  // "msg" marks a whole message RTL; "para" marks a message whose blocks decide
  // for themselves. Blocks carry "rtl" or "ltr" either way.
  const CODE_LTR = ':is(pre, pre *, .composer-message-codeblock, [class*="code-block"], [class*="codeblock"], .monaco-editor, .cm-editor)'
  const ITEM_BLOCK = ':is(p, h1, h2, h3, h4, h5, h6, blockquote)'
  // The bullet is on the item, or on its first paragraph when it has several.
  const AGENT_BULLET = (side) =>
    `ul[${ATTR}="${side}"] > li[data-md-list-item]:not([data-md-task-item]) > p:first-child::before, ul[${ATTR}="${side}"] > li[data-md-list-item]:not([data-md-task-item])::before`
  const CSS = `
    [${ATTR}="msg"] { direction: rtl !important; text-align: right !important; }
    [${ATTR}="msg"] [${ATTR}="rtl"] { direction: rtl !important; text-align: right !important; }
    [${ATTR}="msg"] [${ATTR}="ltr"] { direction: ltr !important; text-align: right !important; }
    /* An English item in an RTL list keeps its bullet on the right with the rest. */
    [${ATTR}="msg"] li[${ATTR}="ltr"] { direction: rtl !important; unicode-bidi: plaintext !important; }
    [${ATTR}="msg"] :is(ul, ol)[${ATTR}="rtl"] { padding-right: 1.5em !important; padding-left: 0 !important; }

    [${ATTR}="para"] [${ATTR}="rtl"] { direction: rtl !important; text-align: right !important; }
    [${ATTR}="para"] [${ATTR}="ltr"] { direction: ltr !important; text-align: left !important; }
    [${ATTR}="para"] :is(ul, ol)[${ATTR}="rtl"] { padding-right: 1.5em !important; padding-left: 0 !important; }
    /*
      An item, or a paragraph inside one, that disagrees with its list keeps the
      list's side for its bullet and alignment, and takes its reading order from
      its own first strong letter.
    */
    [${ATTR}="para"] :is(ul, ol)[${ATTR}="rtl"] > li[${ATTR}="ltr"],
    [${ATTR}="para"] :is(ul, ol)[${ATTR}="rtl"] > li > ${ITEM_BLOCK}[${ATTR}="ltr"] {
      direction: rtl !important; text-align: right !important; unicode-bidi: plaintext !important;
    }
    [${ATTR}="para"] :is(ul, ol)[${ATTR}="ltr"] > li[${ATTR}="rtl"],
    [${ATTR}="para"] :is(ul, ol)[${ATTR}="ltr"] > li > ${ITEM_BLOCK}[${ATTR}="rtl"] {
      direction: ltr !important; text-align: left !important; unicode-bidi: plaintext !important;
    }

    /*
      The Agents window types its bullet into the item's first line, as an
      invisible character with a border around it. The browser then orders it
      with the words: before an English word in an Arabic item it lands on the
      far side of that word. Pinning it to the list's side, at the size and
      place Cursor gives it, takes it out of the sentence.
    */
    ${AGENT_BULLET('rtl')}, ${AGENT_BULLET('ltr')} {
      position: absolute !important; top: calc(.5lh - round(.333333em, 1px) / 2) !important;
      box-sizing: border-box !important; width: round(.333333em, 1px) !important; height: round(.333333em, 1px) !important;
      margin: 0 !important; padding: 0 !important; font-size: inherit !important; line-height: inherit !important;
    }
    ${AGENT_BULLET('rtl')} { right: round(.333333em, 1px) !important; left: auto !important; }
    ${AGENT_BULLET('ltr')} { left: round(.333333em, 1px) !important; right: auto !important; }

    :is([${ATTR}="msg"], [${ATTR}="para"]) ${CODE_LTR} { direction: ltr !important; text-align: left !important; }
    :is([${ATTR}="msg"], [${ATTR}="para"]) code { direction: ltr !important; unicode-bidi: isolate !important; }
    textarea[${ATTR}="rtl"] { direction: rtl !important; text-align: right !important; }

    /* Cursor spaces the question card with left-side margins, mirrored here. */
    ${CLASSIC_QUESTION_SELECTOR}[${ATTR}="msg"] { margin-left: 0 !important; margin-right: 4px !important; }
    ${CLASSIC_QUESTION_SELECTOR}[${ATTR}="msg"] ${QUESTION_LABEL_SELECTOR} { margin-left: 0 !important; margin-right: 6px !important; }
    ${CLASSIC_QUESTION_SELECTOR}[${ATTR}="msg"] .composer-questionnaire-toolbar-options { margin-left: 0 !important; margin-right: -4px !important; }
    ${CLASSIC_QUESTION_SELECTOR}[${ATTR}="msg"] .composer-questionnaire-toolbar-question-number { text-align: right !important; }
    /* The "Other..." box reads in whatever direction is typed into it, starting from the right. */
    :is(${QUESTION_SELECTOR})[${ATTR}="msg"] :is(textarea, input) { unicode-bidi: plaintext !important; text-align: right !important; }
    /* Cursor's placeholder is English; RTL would print it as "...Other". */
    :is(${QUESTION_SELECTOR})[${ATTR}="msg"] :is(textarea, input):placeholder-shown { direction: ltr !important; }
  `

  const proseText = (element) => {
    if (element.tagName === 'TEXTAREA') return element.value
    let text = ''
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.parentElement && node.parentElement.closest(CODE_SELECTOR)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    })
    while (walker.nextNode()) text += walker.currentNode.nodeValue
    return text
  }

  // Null when there are no letters at all (emoji, numbers, a code-only reply),
  // which leaves the element to inherit instead of guessing.
  const rtlShare = (element) => {
    const words = (proseText(element).match(WORD) || []).filter((word) => HAS_LETTER.test(word))
    if (!words.length) return null
    return words.filter((word) => HAS_RTL_LETTER.test(word)).length / words.length
  }

  const install = () => {
    if (window.__smartRtl) window.__smartRtl.stop()

    const config = readConfig()

    const setDirection = (element, share) => {
      if (share === null) element.removeAttribute(ATTR)
      else element.setAttribute(ATTR, share >= config.threshold ? 'rtl' : 'ltr')
    }

    // ProseMirror and Lexical own their child nodes: an attribute written onto
    // a paragraph makes them re-read and redraw it, dropping the attribute, so
    // paragraphs inside an editor are never touched. Only the editor's own
    // element carries an id, which both editors leave alone, and each of its
    // paragraphs is styled from this sheet through its position under it.
    const editorRules = new Map()
    let nextEditorId = 1

    const renderEditorRules = () => {
      for (const root of editorRules.keys()) if (!root.isConnected) editorRules.delete(root)
      let sheet = document.getElementById(EDITOR_STYLE_ELEMENT_ID)
      if (!sheet) {
        sheet = document.createElement('style')
        sheet.id = EDITOR_STYLE_ELEMENT_ID
        ;(document.head || document.documentElement).appendChild(sheet)
      }
      sheet.textContent = [...editorRules.values()].join('\n')
    }

    const clearEditorRules = (root) => {
      if (editorRules.delete(root)) renderEditorRules()
    }

    const clear = (root) => {
      root.removeAttribute(ATTR)
      root.querySelectorAll(`[${ATTR}]`).forEach((element) => element.removeAttribute(ATTR))
      clearEditorRules(root)
    }

    const proseElements = (root, selector) =>
      [...root.querySelectorAll(selector)].filter((element) => !element.closest(CODE_SELECTOR))

    const markWholeMessage = (root, share, isEditor) => {
      if (share === null || share < config.threshold) {
        clear(root)
        return
      }
      root.setAttribute(ATTR, 'msg')
      if (isEditor) return

      // Lists and tables follow the message so bullets and columns line up on
      // one side; their items and cells still get their own reading direction.
      proseElements(root, CONTAINER_SELECTOR).forEach((element) => element.setAttribute(ATTR, 'rtl'))
      proseElements(root, BLOCK_SELECTOR).forEach((element) => setDirection(element, rtlShare(element)))
    }

    const markEachParagraph = (root, blocks) => {
      // An English reply quoting a few Arabic words has no RTL paragraph, and
      // is left exactly as drawn rather than re-marked LTR block by block.
      const shares = blocks.map(rtlShare)
      if (!shares.some((share) => share !== null && share >= config.threshold)) {
        clear(root)
        return
      }

      root.setAttribute(ATTR, 'para')
      // A list or table goes with most of its items, which is where its bullets
      // and first column end up. Items are counted, not letters: an Arabic item
      // full of English terms like `await` is still one Arabic item.
      proseElements(root, CONTAINER_SELECTOR).forEach((element) => {
        const items = [...element.querySelectorAll(element.tagName === 'TABLE' ? 'td, th' : ':scope > li')]
        const votes = items.map(rtlShare).filter((share) => share !== null)
        if (votes.length === 0) return element.removeAttribute(ATTR)
        const rtlVotes = votes.filter((share) => share >= config.threshold).length
        element.setAttribute(ATTR, rtlVotes * 2 >= votes.length ? 'rtl' : 'ltr')
      })
      blocks.forEach((element, index) => setDirection(element, shares[index]))
    }

    const pathSelector = (root, element) => {
      const steps = []
      for (let node = element; node && node !== root; node = node.parentElement) {
        steps.unshift(`> :nth-child(${[...node.parentElement.children].indexOf(node) + 1})`)
      }
      return `[${EDITOR_ATTR}="${root.getAttribute(EDITOR_ATTR)}"] ${steps.join(' ')}`
    }

    // Cursor's editor keeps the room for its bullets in these variables. The
    // swapped padding points at them rather than at a measured size: a preview
    // can be marked before its stylesheet arrives, and a size measured then is
    // zero, which leaves the bullet sitting on the first word. The browser's
    // own list indent is the fallback for editors that define neither.
    const LIST_PADDING = 'var(--rte-list-padding-left, 40px)'
    const ITEM_PADDING = 'var(--rte-list-marker-column, 0px)'

    const mirroredPadding = (selector, room) =>
      `${selector} { padding-left: 0 !important; padding-right: ${room} !important; }`

    // The same decisions as markEachParagraph, written as rules instead of
    // attributes. A paragraph in a list that disagrees with the list reads in
    // its own direction but stays on the list's side, as it does in a reply.
    const markEditorParagraphs = (root, blocks) => {
      const shares = blocks.map(rtlShare)
      if (!shares.some((share) => share !== null && share >= config.threshold)) {
        clear(root)
        return
      }

      root.setAttribute(ATTR, 'para')
      if (!root.hasAttribute(EDITOR_ATTR)) root.setAttribute(EDITOR_ATTR, String(nextEditorId++))

      const isRtl = (share) => share !== null && share >= config.threshold
      const rules = []
      const listSides = new Map()
      proseElements(root, CONTAINER_SELECTOR).forEach((element) => {
        const items = [...element.querySelectorAll(element.tagName === 'TABLE' ? 'td, th' : ':scope > li')]
        const votes = items.map(rtlShare).filter((share) => share !== null)
        if (votes.length === 0) return
        const side = votes.filter(isRtl).length * 2 >= votes.length ? 'rtl' : 'ltr'
        listSides.set(element, side)
        if (side === 'rtl') {
          const list = pathSelector(root, element)
          rules.push(`${list} { direction: rtl !important; text-align: right !important; }`)
          if (element.tagName !== 'TABLE') {
            // Cursor's editor draws its own bullet, `li::before` pinned with
            // `left: 0`, and keeps room for it with `padding-left`. Neither
            // flips with direction, so both are mirrored here: the bullet
            // moves to the right edge and the room it needs moves with it.
            rules.push(mirroredPadding(list, LIST_PADDING))
            ;[...element.children].forEach((item) => {
              // A checklist item lays its checkbox out in a row, which flips by itself.
              if (item.tagName !== 'LI' || item.getAttribute('data-type') === 'taskItem') return
              const itemSelector = pathSelector(root, item)
              rules.push(mirroredPadding(itemSelector, ITEM_PADDING))
              rules.push(`${itemSelector}::before { left: auto !important; right: 0 !important; }`)
            })
          }
        }
      })

      blocks.forEach((element, index) => {
        if (shares[index] === null) return
        const own = isRtl(shares[index]) ? 'rtl' : 'ltr'
        const container = element.parentElement && element.parentElement.closest(CONTAINER_SELECTOR)
        const side = container && root.contains(container) ? listSides.get(container) : undefined
        if (side === undefined) {
          if (own === 'rtl') rules.push(`${pathSelector(root, element)} { direction: rtl !important; text-align: right !important; }`)
        } else if (own !== side) {
          rules.push(`${pathSelector(root, element)} { unicode-bidi: plaintext !important; text-align: ${side === 'rtl' ? 'right' : 'left'} !important; }`)
        }
      })

      editorRules.set(root, rules.join('\n'))
      renderEditorRules()
    }

    const markQuestion = (question) => {
      const labelId = question.getAttribute('aria-labelledby')
      const label =
        question.querySelector(`${QUESTION_LABEL_SELECTOR}, .ui-tray-step__title`) ||
        (labelId && question.ownerDocument.getElementById(labelId))
      const labelShare = label ? rtlShare(label) : null
      const share = labelShare === null ? rtlShare(question) : labelShare
      if (share === null || share < config.threshold) {
        clear(question)
        return
      }
      question.setAttribute(ATTR, 'msg')
      // Each option keeps its own reading order, right-aligned with the rest.
      question.querySelectorAll(OPTION_LABEL_SELECTOR).forEach((option) => setDirection(option, rtlShare(option)))
    }

    const processMessage = (root) => {
      if (!root.isConnected) return
      if (root.matches(QUESTION_SELECTOR)) return markQuestion(root)
      const share = rtlShare(root)

      // Nothing right-to-left anywhere: leave the message exactly as drawn.
      if (!share) {
        if (root.hasAttribute(ATTR)) clear(root)
        return
      }

      // ProseMirror watches its content even when read-only, so its previews
      // count as editors too.
      const isEditor = root.matches(`${EDITABLE_SELECTOR}, .ProseMirror, [data-lexical-editor]`)
      const blocks = proseElements(root, BLOCK_SELECTOR)

      // Plain text with no paragraphs, like a short user bubble, is one block.
      if (config.mode === 'message' || blocks.length === 0) {
        if (isEditor) clearEditorRules(root)
        markWholeMessage(root, share, isEditor)
      } else if (isEditor) markEditorParagraphs(root, blocks)
      else markEachParagraph(root, blocks)
    }

    const messageFor = (node) => {
      const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement
      if (!element || element.closest(NEVER_SELECTOR)) return null

      // A question owns everything inside it, markdown included.
      const question = element.closest(QUESTION_SELECTOR)
      if (question) return question

      let root = element.closest(config.messageSelector)
      if (root) {
        let outer
        while ((outer = root.parentElement && root.parentElement.closest(config.messageSelector))) root = outer
        return root
      }
      // A generic match holding another one is a wrapper, not a message.
      const generic = element.closest(GENERIC_SELECTOR)
      return generic && !generic.querySelector(GENERIC_SELECTOR) ? generic : null
    }

    const messagesIn = (element) => {
      const found = new Set()
      const selector = `${QUESTION_SELECTOR}, ${config.messageSelector}, ${GENERIC_SELECTOR}`
      // querySelectorAll skips the element itself, which is often the message
      // when a reply is mounted in one piece.
      const matches = [...element.querySelectorAll(selector)]
      if (element.matches(selector)) matches.push(element)
      matches.forEach((match) => {
        const root = messageFor(match)
        if (root) found.add(root)
      })
      return found
    }

    // Streaming replies mutate many times a second, so work is batched per
    // frame and each message is judged once per frame at most.
    const pending = new Set()
    let isScheduled = false
    const schedule = (root) => {
      pending.add(root)
      if (isScheduled) return
      isScheduled = true
      requestAnimationFrame(() => {
        isScheduled = false
        const batch = [...pending]
        pending.clear()
        batch.forEach(processMessage)
      })
    }

    // Attributes are not observed: the ones written here would otherwise feed
    // straight back into the observer.
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        const root = messageFor(mutation.target)
        if (root) schedule(root)
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) messagesIn(node).forEach(schedule)
          })
        }
      }
    })

    const onInput = (event) => {
      const target = event.target
      if (target && target.tagName === 'TEXTAREA' && !target.closest('.monaco-editor')) {
        setDirection(target, rtlShare(target))
      }
    }

    let style = document.getElementById(STYLE_ELEMENT_ID)
    if (!style) {
      style = document.createElement('style')
      style.id = STYLE_ELEMENT_ID
      ;(document.head || document.documentElement).appendChild(style)
    }
    style.textContent = CSS

    messagesIn(document.body).forEach(processMessage)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    document.addEventListener('input', onInput, true)

    const stop = () => {
      observer.disconnect()
      document.removeEventListener('input', onInput, true)
      ;[STYLE_ELEMENT_ID, EDITOR_STYLE_ELEMENT_ID].forEach((id) => {
        const ownStyle = document.getElementById(id)
        if (ownStyle) ownStyle.remove()
      })
      document.querySelectorAll(`[${ATTR}]`).forEach((element) => element.removeAttribute(ATTR))
      document.querySelectorAll(`[${EDITOR_ATTR}]`).forEach((element) => element.removeAttribute(EDITOR_ATTR))
      delete window.__smartRtl
    }

    window.__smartRtl = { stop, config }
  }

  if (document.body) install()
  else document.addEventListener('DOMContentLoaded', install, { once: true })
})()
;
