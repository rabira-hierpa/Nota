import type { CopyReason } from "@shared/types/system-dictation";

/** What the dictation pill shows. */
export type PillView =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "listening"; startedAt: number }
  | { kind: "transcribing" }
  | { kind: "pasted" }
  /** The text is on the clipboard, for the user to paste. */
  | { kind: "copied"; reason: CopyReason }
  /** The model heard no words. */
  | { kind: "empty" }
  /** In the interface's language, or an English message from main (shown through `translate`). */
  | { kind: "error"; message: string };
