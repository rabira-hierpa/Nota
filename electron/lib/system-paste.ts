import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { clipboard, ClipboardItem, shell, systemPreferences } from "electron";
import { commandOnPath, pasteRoute } from "@main/lib/paste-keys";
import type { Keystroke, PasteRoute } from "@main/lib/paste-keys";
import { pasteText } from "@main/lib/paste-text";
import type { ClipboardAccess, PasteOutcome } from "@main/lib/paste-text";
import type { PasteAccess } from "@shared/types/system-dictation";

/** osascript and xdotool answer in well under a second; PowerShell can take a few on a cold start. */
const PRESS_TIMEOUT_MS = 8000;
const MAC_ACCESSIBILITY_SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

/** One clipboard entry, read out in full: an entry from clipboard.read() only fetches its data when asked. */
type SavedEntry = Record<string, Blob | Electron.ClipboardBookmark>;

async function readEntry(item: Electron.ClipboardItem): Promise<SavedEntry> {
  const entry: SavedEntry = {};
  for (const type of item.types) {
    try {
      entry[type] = await item.getType(type);
    } catch {
      // A kind the platform offered but couldn't hand over: put back the rest.
    }
  }
  return entry;
}

/** Every kind the clipboard holds (text, rich text, pictures, files), so a paste can put it all back. */
const systemClipboard: ClipboardAccess<SavedEntry[]> = {
  save: async () => Promise.all((await clipboard.read()).map(readEntry)),
  restore: async (saved) => {
    const entries = saved.filter((entry) => Object.keys(entry).length > 0);
    if (entries.length === 0) clipboard.clear();
    else await clipboard.write(entries.map((entry) => new ClipboardItem(entry)));
  },
  writeText: (text) => clipboard.writeText(text),
  readText: () => clipboard.readText(),
};

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function currentRoute(): PasteRoute {
  return pasteRoute({
    platform: process.platform,
    env: process.env,
    trusted: () => systemPreferences.isTrustedAccessibilityClient(false),
    hasCommand: (name) => commandOnPath(name, process.env.PATH, isExecutable),
  });
}

function pressKeys({ command, args }: Keystroke): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: PRESS_TIMEOUT_MS, windowsHide: true }, (error) => {
      if (error) console.error(`[dictation] ${command} couldn't press paste:`, error.code ?? error.signal ?? "failed");
      resolve(!error);
    });
  });
}

/** Pastes into the app in front, or leaves the text on the clipboard. */
export function pasteIntoFrontApp(text: string): Promise<PasteOutcome> {
  return pasteText(text, {
    clipboard: systemClipboard,
    route: currentRoute,
    press: pressKeys,
    later: (task, ms) =>
      setTimeout(() => {
        task().catch((error: Error) => console.error("[dictation] couldn't put the clipboard back:", error.message));
      }, ms),
  });
}

/** Whether pasting works here, or what it needs first. */
export function pasteAccess(): PasteAccess {
  const route = currentRoute();
  if (route.kind === "needsPermission" || route.kind === "needsTool") return route.kind;
  return "ready";
}

/**
 * macOS: asks for Accessibility (the system's own prompt, which also lists
 * Nota there) and opens that settings page. Elsewhere there is nothing to grant.
 */
export async function requestPastePermission(): Promise<void> {
  if (process.platform !== "darwin") return;
  if (systemPreferences.isTrustedAccessibilityClient(true)) return;
  await shell.openExternal(MAC_ACCESSIBILITY_SETTINGS);
}
