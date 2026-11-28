import * as vscode from 'vscode'
import { SETTINGS_SECTION, readRuntimeConfig } from './config'
import {
  CUSTOM_UI_STYLE_ID,
  isCustomUiStyleInstalled,
  registerImport,
  runCustomUiStyleReload,
  unregisterImport,
} from './customUiStyle'
import { patchMolten, unpatchMolten } from './molten'
import { writeRuntimeFile } from './runtime'

const APPLY_COMMAND = 'smartRtl.apply'
const REMOVE_COMMAND = 'smartRtl.remove'
const EXTENSION_SEARCH_COMMAND = 'workbench.extensions.search'

const RELOAD_ACTION = 'Reload now'
const LATER_ACTION = 'Later'
const SHOW_EXTENSION_ACTION = 'Show extension'

const promptReload = async (message: string): Promise<void> => {
  const choice = await vscode.window.showInformationMessage(message, RELOAD_ACTION, LATER_ACTION)
  if (choice === RELOAD_ACTION) await runCustomUiStyleReload()
}

const warnMissingDependency = async (): Promise<void> => {
  const choice = await vscode.window.showWarningMessage(
    'Smart RTL relies on the Custom UI Style extension to inject itself into Cursor. Install or enable it, then run "Smart RTL: Apply Settings and Reload".',
    SHOW_EXTENSION_ACTION,
  )

  if (choice === SHOW_EXTENSION_ACTION) {
    await vscode.commands.executeCommand(EXTENSION_SEARCH_COMMAND, CUSTOM_UI_STYLE_ID)
  }
}

interface SyncOptions {
  alwaysPromptReload: boolean
}

// The Agents window in Cursor 3.32 and later. Failing here, say on a
// read-only install, leaves the classic chat working through Custom UI Style.
const syncMolten = async (
  context: vscode.ExtensionContext,
  script: string,
): Promise<boolean> => {
  try {
    return await patchMolten(context, script)
  } catch (error) {
    void vscode.window.showWarningMessage(
      `Smart RTL could not add itself to Cursor's Agents window: ${String(error)}`,
    )
    return false
  }
}

const sync = async (
  context: vscode.ExtensionContext,
  { alwaysPromptReload }: SyncOptions,
): Promise<void> => {
  const { filePath, contents, didChange } = await writeRuntimeFile(context, readRuntimeConfig())
  const didPatchMolten = await syncMolten(context, contents)

  if (!isCustomUiStyleInstalled()) {
    await warnMissingDependency()
    return
  }

  const didRegister = await registerImport(filePath)

  // Registering edits Custom UI Style's own settings, which makes it raise its
  // own "apply now?" prompt, and applying restarts Cursor, which also picks up
  // the Agents window. Adding ours on top would ask twice for one change.
  if (didRegister) return

  if (didPatchMolten) {
    await promptReload('Smart RTL updated itself in Cursor\'s Agents window. Restart Cursor to apply it.')
  } else if (didChange || alwaysPromptReload) {
    await promptReload('Smart RTL updated its injected script. Reload to apply it.')
  }
}

const remove = async (): Promise<void> => {
  const didUnregister = await unregisterImport()
  let didUnpatch = false
  try {
    didUnpatch = await unpatchMolten()
  } catch (error) {
    void vscode.window.showWarningMessage(
      `Smart RTL could not remove itself from Cursor's Agents window: ${String(error)}`,
    )
  }

  // Unregistering also edits Custom UI Style's settings, so it prompts to
  // re-apply and strip the script from Cursor on its own.
  const message = didUnregister || didUnpatch
    ? 'Smart RTL will be gone from Cursor after the next restart.'
    : 'Smart RTL is not currently injected.'

  void vscode.window.showInformationMessage(message)
}

export const activate = async (context: vscode.ExtensionContext): Promise<void> => {
  context.subscriptions.push(
    vscode.commands.registerCommand(APPLY_COMMAND, () =>
      sync(context, { alwaysPromptReload: true }),
    ),
    vscode.commands.registerCommand(REMOVE_COMMAND, remove),
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration(SETTINGS_SECTION)) {
        await sync(context, { alwaysPromptReload: false })
      }
    }),
  )

  await sync(context, { alwaysPromptReload: false })
}

export const deactivate = (): void => {
  // The injected script lives inside Cursor's patched files, so tearing it
  // down is an explicit user action through the remove command, or the
  // uninstall hook.
}
