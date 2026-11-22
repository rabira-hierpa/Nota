import type { z } from "zod";
import type {
  abandonDictationInputSchema,
  holdKeySchema,
  pauseDictationShortcutInputSchema,
  pillCommandSchema,
  submitDictationInputSchema,
  systemDictationSettingsSchema,
} from "@shared/schemas/system-dictation";

export type SystemDictationSettings = z.infer<typeof systemDictationSettingsSchema>;
export type HoldKey = z.infer<typeof holdKeySchema>;
export type SubmitDictationInput = z.infer<typeof submitDictationInputSchema>;
export type AbandonDictationInput = z.infer<typeof abandonDictationInputSchema>;
export type PauseDictationShortcutInput = z.infer<typeof pauseDictationShortcutInputSchema>;
export type PillCommand = z.infer<typeof pillCommandSchema>;

/**
 * Whether Nota can paste into other apps: it may need a permission (macOS
 * Accessibility) or a tool (xdotool, wtype or ydotool on Linux). Without
 * them the text is left on the clipboard.
 */
export type PasteAccess = "ready" | "needsPermission" | "needsTool";

/**
 * Whether holding a key can start dictation: only on macOS, with Nota's key
 * listener, and once Nota may watch the keyboard (the Accessibility access
 * pasting needs too).
 */
export type HoldAccess = "ready" | "needsPermission" | "unavailable";

export interface SystemDictationStatus {
  settings: SystemDictationSettings;
  paste: PasteAccess;
  hold: HoldAccess;
  /** macOS acts on the 🌐 fn key too (emoji, input source, its own dictation) unless set to do nothing. */
  fnKeyTaken: boolean;
}

/** Why the text was left on the clipboard instead of pasted ("off": pasting turned off, as in e2e tests). */
export type CopyReason = "permission" | "noTool" | "failed" | "off";

/** What became of a dictation once it was transcribed. */
export type DictationOutcome =
  | { kind: "pasted" }
  | { kind: "copied"; reason: CopyReason }
  /** The model heard no words. */
  | { kind: "empty" }
  /** Cancelled (Escape, or a click on the pill) before the text arrived. */
  | { kind: "cancelled" };
