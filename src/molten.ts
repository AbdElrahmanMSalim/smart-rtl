import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import * as vscode from 'vscode'
import { MOLTEN_SCRIPT_NAME, withPatch, withoutPatch } from './moltenHtml'
import { readExisting } from './runtime'

// Cursor 3.32 builds its Agents window from a separate renderer, "molten",
// loaded from its own `molten/dist/renderer/index.html`. Custom UI Style only
// patches the classic `workbench.html`, so nothing it injects reaches that
// window. The script is copied next to molten's page instead and loaded with a
// tag of our own, between markers so it can be found and taken out again.
//
// A Cursor update replaces the page and drops both, which the next activation
// notices and puts back.

// Where the patch went, read by scripts/uninstall.js after the extension is
// gone and `vscode.env.appRoot` is no longer there to ask.
export const MOLTEN_PATH_RECORD = 'molten-renderer-dir.txt'

const rendererDir = (): string => path.join(vscode.env.appRoot, 'molten', 'dist', 'renderer')

const writeIfChanged = async (filePath: string, contents: string): Promise<boolean> => {
  if ((await readExisting(filePath)) === contents) return false
  await fs.writeFile(filePath, contents, 'utf-8')
  return true
}

// Resolves true when anything on disk changed, which only takes effect once
// the Agents window is reopened. VS Code and older Cursor have no molten
// renderer, and are left alone.
export const patchMolten = async (
  context: vscode.ExtensionContext,
  script: string,
): Promise<boolean> => {
  const directory = rendererDir()
  const indexPath = path.join(directory, 'index.html')
  const html = await readExisting(indexPath)
  if (html === null) return false

  const patched = withPatch(html)
  if (patched === html && !html.includes(MOLTEN_SCRIPT_NAME)) return false

  // The script first, so the tag never points at a file that is not there yet.
  const didWriteScript = await writeIfChanged(path.join(directory, MOLTEN_SCRIPT_NAME), script)
  const didWritePage = await writeIfChanged(indexPath, patched)

  const storage = context.globalStorageUri.fsPath
  await fs.mkdir(storage, { recursive: true })
  await writeIfChanged(path.join(storage, MOLTEN_PATH_RECORD), directory)

  return didWriteScript || didWritePage
}

export const unpatchMolten = async (): Promise<boolean> => {
  const directory = rendererDir()
  const indexPath = path.join(directory, 'index.html')
  const html = await readExisting(indexPath)
  if (html === null) return false

  const didWritePage = await writeIfChanged(indexPath, withoutPatch(html))
  await fs.rm(path.join(directory, MOLTEN_SCRIPT_NAME), { force: true })
  return didWritePage
}
