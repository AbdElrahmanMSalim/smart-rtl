// Pure edits to the Agents window page, kept apart from the `vscode` API so
// test/runtime.test.js can exercise them directly. scripts/uninstall.js repeats
// the removal on its own, since it runs after the extension is gone.

export const MOLTEN_SCRIPT_NAME = 'smart-rtl.js'

const START_MARKER = '<!-- Smart RTL Start -->'
const END_MARKER = '<!-- Smart RTL End -->'
const PATCH_PATTERN = /[ \t]*<!-- Smart RTL Start -->[\s\S]*?<!-- Smart RTL End -->\n?/g

// A module script runs after the page is parsed, so `document.body` exists by
// then. Molten's CSP allows scripts from 'self', which a file next to the page is.
const TAG = `${START_MARKER}<script type="module" src="./${MOLTEN_SCRIPT_NAME}"></script>${END_MARKER}`

export const isPatched = (html: string): boolean => html.includes(START_MARKER)

// Returns the page unchanged when there is no </head> to anchor on, so an
// unrecognised layout is left alone rather than guessed at.
export const withPatch = (html: string): string => {
  if (isPatched(html) || !html.includes('</head>')) return html
  return html.replace('</head>', `  ${TAG}\n  </head>`)
}

export const withoutPatch = (html: string): string => html.replace(PATCH_PATTERN, '')
