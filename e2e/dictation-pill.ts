import { expect } from "@playwright/test";
import type { ElectronApplication, Page } from "@playwright/test";

const PILL_ROUTE = "/dictation";

/** Each clipboard entry read out in full, kept in main while a test borrows the clipboard. */
type SavedClipboard = Record<string, Blob | Electron.ClipboardBookmark>[];

interface MainGlobals {
  notaE2eClipboard?: SavedClipboard;
}

export interface PillWindowState {
  visible: boolean;
  focused: boolean;
}

function findPill(app: ElectronApplication): Page | undefined {
  return app.windows().find((window) => window.url().includes(PILL_ROUTE));
}

/** The pill's page, which main loads, hidden, soon after starting. */
export async function pillPage(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => findPill(app) !== undefined).toBe(true);
  const pill = findPill(app);
  if (!pill) throw new Error("The dictation pill never loaded.");
  await pill.waitForLoadState("domcontentloaded");
  return pill;
}

/** Main counts presses closer together than 300 ms once (a held shortcut repeats); a test waits a little longer. */
const PRESS_GAP_MS = 400;
const lastPress = new WeakMap<ElectronApplication, number>();

/** Does what the global shortcut does, through the menu item that shows it: a test can't press keys system-wide. */
export async function pressDictationShortcut(app: ElectronApplication): Promise<void> {
  const wait = (lastPress.get(app) ?? 0) + PRESS_GAP_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastPress.set(app, Date.now());
  const clicked = await app.evaluate(({ Menu }) => {
    const items = (Menu.getApplicationMenu()?.items ?? []).flatMap((menu) => menu.submenu?.items ?? []);
    const item = items.find((candidate) => candidate.label.startsWith("Dictate into any app"));
    item?.click();
    return item !== undefined;
  });
  expect(clicked).toBe(true);
}

export function pillWindow(app: ElectronApplication): Promise<PillWindowState> {
  return app.evaluate(({ BrowserWindow }, route) => {
    const pill = BrowserWindow.getAllWindows().find((window) => window.webContents.getURL().includes(route));
    return { visible: pill?.isVisible() ?? false, focused: pill?.isFocused() ?? false };
  }, PILL_ROUTE);
}

/** Escape cancels from any app, so main takes it from them only while dictation runs. */
export function escapeTaken(app: ElectronApplication): Promise<boolean> {
  return app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered("Escape"));
}

export function clipboardText(app: ElectronApplication): Promise<string> {
  return app.evaluate(({ clipboard }) => clipboard.readText());
}

/** Dictation leaves its text on the clipboard: keep what the person running the tests had there. */
export async function saveClipboard(app: ElectronApplication): Promise<void> {
  await app.evaluate(async ({ clipboard }) => {
    const entries = await Promise.all(
      (await clipboard.read()).map(async (item) => {
        const entry: Record<string, Blob | Electron.ClipboardBookmark> = {};
        for (const type of item.types) {
          try {
            entry[type] = await item.getType(type);
          } catch {
            // A kind the platform offered but couldn't hand over: put back the rest.
          }
        }
        return entry;
      }),
    );
    (globalThis as MainGlobals).notaE2eClipboard = entries;
  });
}

export async function restoreClipboard(app: ElectronApplication): Promise<void> {
  await app.evaluate(async ({ clipboard, ClipboardItem }) => {
    const saved = ((globalThis as MainGlobals).notaE2eClipboard ?? []).filter((entry) => Object.keys(entry).length > 0);
    if (saved.length === 0) clipboard.clear();
    else await clipboard.write(saved.map((entry) => new ClipboardItem(entry)));
  });
}
