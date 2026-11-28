import type { Keystroke, PasteRoute } from "@main/lib/paste-keys";
import type { DictationOutcome } from "@shared/types/system-dictation";

/** The system clipboard; `S` is whatever it held before, kept to put back. */
export interface ClipboardAccess<S> {
  save(): Promise<S>;
  restore(saved: S): Promise<void>;
  writeText(text: string): Promise<void>;
  readText(): Promise<string>;
}

export interface PasteDeps<S> {
  clipboard: ClipboardAccess<S>;
  route: () => PasteRoute;
  /** Presses paste; false if the program failed. */
  press: (keystroke: Keystroke) => Promise<boolean>;
  /** Runs a task later (the clipboard is put back once the app has read it). */
  later: (task: () => Promise<void>, ms: number) => void;
}

export type PasteOutcome = Extract<DictationOutcome, { kind: "pasted" | "copied" }>;

/** Apps read the clipboard when the paste keys arrive; this leaves the slowest time to. */
export const RESTORE_CLIPBOARD_AFTER_MS = 800;

const COPY_REASON = { needsPermission: "permission", needsTool: "noTool", off: "off" } as const;

/**
 * Types text into the app in front by pasting it: the clipboard is saved,
 * the text put on it, paste pressed, and the clipboard put back a moment
 * later (unless something else was copied meanwhile). Where paste can't be
 * pressed, the text stays on the clipboard for the user to paste.
 */
export async function pasteText<S>(text: string, deps: PasteDeps<S>): Promise<PasteOutcome> {
  const route = deps.route();
  if (route.kind !== "keys") {
    await deps.clipboard.writeText(text);
    return { kind: "copied", reason: COPY_REASON[route.kind] };
  }
  const saved = await deps.clipboard.save();
  await deps.clipboard.writeText(text);
  if (!(await deps.press(route.keystroke))) return { kind: "copied", reason: "failed" };
  deps.later(async () => {
    if ((await deps.clipboard.readText()) === text) await deps.clipboard.restore(saved);
  }, RESTORE_CLIPBOARD_AFTER_MS);
  return { kind: "pasted" };
}
