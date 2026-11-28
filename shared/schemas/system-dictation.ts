import { z } from "zod";
import { modelIdSchema } from "@shared/schemas/engine";
import { WAV_BYTES_PER_SECOND, WAV_HEADER_BYTES, wavSchema } from "@shared/schemas/note";

/**
 * Dictation into other apps: hold a key (fn by default, on macOS) and speak,
 * or press a shortcut to start and again to stop; the transcript is pasted
 * wherever the cursor is.
 */

/** The longest one dictation may run; the pill stops itself before this. */
export const MAX_SYSTEM_DICTATION_MS = 10 * 60 * 1000;
const MAX_SYSTEM_DICTATION_BYTES = WAV_HEADER_BYTES + (MAX_SYSTEM_DICTATION_MS / 1000) * WAV_BYTES_PER_SECOND;

export const DEFAULT_DICTATION_ACCELERATOR = "CmdOrCtrl+Shift+Space";

const MODIFIERS: readonly string[] = ["CmdOrCtrl", "Ctrl", "Alt", "Shift", "Super"];
/** The keys a dictation shortcut may end in: what the Settings field records. */
const KEY = /^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|[-=[\];',./`\\])$/;
const FUNCTION_KEY = /^F(?:[1-9]|1\d|2[0-4])$/;

/**
 * Whether an Electron accelerator can be the dictation shortcut: modifiers,
 * each once, then one key. A letter alone or with Shift alone would take
 * ordinary typing away from every app, so only function keys go without
 * ⌘, Ctrl, Alt or Super.
 */
export function isDictationAccelerator(value: string): boolean {
  const parts = value.split("+");
  const key = parts.pop();
  if (!key || !KEY.test(key)) return false;
  if (new Set(parts).size !== parts.length || !parts.every((part) => MODIFIERS.includes(part))) return false;
  return FUNCTION_KEY.test(key) || parts.some((part) => part !== "Shift");
}

export const dictationAcceleratorSchema = z
  .string()
  .max(64)
  .refine(isDictationAccelerator, "That shortcut can't be used for dictation.");

/**
 * Keys that dictate while held (macOS): fn, or a modifier on the right of the
 * keyboard, which little else uses. Other keys type, or belong to shortcuts.
 */
export const holdKeySchema = z.enum(["Fn", "RightCommand", "RightOption", "RightControl", "RightShift"]);

export const DEFAULT_HOLD_KEY = "Fn";

export const systemDictationSettingsSchema = z
  .object({
    enabled: z.boolean(),
    /** Hold it to dictate, let go to transcribe (macOS); null for none. Files from before it existed get fn. */
    holdKey: holdKeySchema.nullable().default(DEFAULT_HOLD_KEY),
    /** Press it to start and again to stop: hands-free, for longer dictation. */
    accelerator: dictationAcceleratorSchema,
    /** Keep each dictation as a voice note, a history of what was said. */
    keepAsNotes: z.boolean(),
  })
  .strict();

export const DEFAULT_SYSTEM_DICTATION: z.infer<typeof systemDictationSettingsSchema> = {
  enabled: true,
  holdKey: DEFAULT_HOLD_KEY,
  accelerator: DEFAULT_DICTATION_ACCELERATOR,
  keepAsNotes: false,
};

/** The pill's recording, to transcribe whole (with sentence ends) and paste. */
export const submitDictationInputSchema = z
  .object({
    audio: wavSchema(MAX_SYSTEM_DICTATION_BYTES),
    model: modelIdSchema,
  })
  .strict();

/** The pill has nothing to send (no microphone, silence); `showing` while it says why. */
export const abandonDictationInputSchema = z.object({ showing: z.boolean() }).strict();

/** Settings is recording a new shortcut: the old one must not start dictation meanwhile. */
export const pauseDictationShortcutInputSchema = z.object({ paused: z.boolean() }).strict();

/** Main → pill: open the microphone, stop and send the recording, or drop it. */
export const pillCommandSchema = z.enum(["start", "stop", "cancel"]);
