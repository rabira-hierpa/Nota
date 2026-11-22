import type { PasteOutcome } from "@main/lib/paste-text";
import { HANDLER_ERRORS } from "@shared/messages";
import type { ModelId } from "@shared/types/engine";
import type { Result } from "@shared/types/result";
import type { DictationOutcome, PillCommand } from "@shared/types/system-dictation";

/** The floating pill that listens: a window that never takes focus from the app in front. */
export interface DictationPill {
  show(): void;
  hide(): void;
  send(command: PillCommand): void;
}

/** A finished dictation, to keep as a voice note. */
export interface Dictation {
  audio: Uint8Array;
  text: string;
  model: ModelId;
}

export interface SystemDictationDeps {
  pill: DictationPill;
  /** Escape cancels from any app, but is taken from them only while dictation runs. */
  setCancelKey: (active: boolean) => void;
  paste: (text: string) => Promise<PasteOutcome>;
  /** Whether the user keeps each dictation as a voice note. */
  keepAsNotes: () => boolean;
  keep: (dictation: Dictation) => Promise<void>;
}

type Phase =
  | { kind: "idle" }
  /** `held`: started by holding a key, and stopped by letting go of it. */
  | { kind: "listening"; session: number; held: boolean }
  /** Stopped: waiting for the pill's recording, then for the model. */
  | { kind: "transcribing"; session: number }
  /** The pill shows a result or a problem for a moment. */
  | { kind: "showing" };

export type DictationPhase = Phase["kind"];

/** How long the pill shows "copied", "nothing heard" or an error. */
export const SHOW_RESULT_MS = 4000;
/** The pill should send its recording within moments of stopping; if it never does (it crashed), give up. */
export const PILL_TIMEOUT_MS = 20_000;
/** A held shortcut can repeat; presses closer together than this count once. */
export const TOGGLE_DEBOUNCE_MS = 300;
/** A tap of the hold key (or fn+← and the like) shouldn't flash the pill: it shows once held this long. */
export const HOLD_SHOW_DELAY_MS = 150;

const CANCELLED: Result<DictationOutcome> = { success: true, data: { kind: "cancelled" } };

/**
 * Dictation into any app. Holding a key (fn) starts the pill listening and
 * letting go stops it; or a shortcut starts it and, pressed again, stops it.
 * The pill sends the recording back, the chosen model transcribes it whole
 * (with sentence ends), and the text is pasted where the user's cursor is.
 * Escape or a click on the pill cancels.
 */
export class SystemDictation {
  private phase: Phase = { kind: "idle" };
  private session = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastToggle = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly deps: SystemDictationDeps,
    private readonly now: () => number = Date.now,
  ) {}

  get state(): DictationPhase {
    return this.phase.kind;
  }

  /** The shortcut: start listening, or stop and transcribe. */
  toggle(): void {
    const now = this.now();
    if (now - this.lastToggle < TOGGLE_DEBOUNCE_MS) return;
    this.lastToggle = now;
    if (this.phase.kind === "listening") this.stop(this.phase.session);
    else if (this.phase.kind !== "transcribing") this.start(false);
  }

  /** The hold key went down: listen while it stays down, unless dictation already runs. */
  holdDown(): void {
    if (this.phase.kind !== "listening" && this.phase.kind !== "transcribing") this.start(true);
  }

  /** The hold key came up: transcribe what was said. */
  holdUp(): void {
    if (this.phase.kind === "listening" && this.phase.held) this.stop(this.phase.session);
  }

  /** Another key went down while the hold key was held: a combination, not dictation. */
  holdInterrupted(): void {
    if (this.phase.kind === "listening" && this.phase.held) this.finish();
  }

  /** Escape, or a click on the pill: drop the recording, or the text still on its way. */
  cancel(): void {
    if (this.phase.kind !== "idle") this.finish();
  }

  /** The pill's recording. Its outcome tells the pill what to show. */
  async submit(
    dictation: Omit<Dictation, "text">,
    transcribe: () => Promise<Result<string>>,
  ): Promise<Result<DictationOutcome>> {
    const phase = this.phase;
    if (phase.kind !== "listening" && phase.kind !== "transcribing") return CANCELLED;
    this.enter({ kind: "transcribing", session: phase.session });
    try {
      return await this.deliver(phase.session, dictation, transcribe);
    } catch (error) {
      console.error("[dictation] couldn't deliver the text:", error instanceof Error ? error.message : error);
      if (this.isCurrent(phase.session)) this.showResult();
      return { success: false, error: HANDLER_ERRORS.generic };
    }
  }

  /** The pill had nothing to send; `showing` while it shows why (no microphone, silence). */
  abandon(showing: boolean): void {
    if (this.phase.kind !== "listening" && this.phase.kind !== "transcribing") return;
    if (showing) this.showResult();
    else this.finish();
  }

  dispose(): void {
    this.clearTimer();
  }

  private async deliver(
    session: number,
    dictation: Omit<Dictation, "text">,
    transcribe: () => Promise<Result<string>>,
  ): Promise<Result<DictationOutcome>> {
    const result = await transcribe();
    if (!this.isCurrent(session)) return CANCELLED;
    if (!result.success) {
      this.showResult();
      return result;
    }
    const text = result.data.trim();
    if (!text) {
      this.showResult();
      return { success: true, data: { kind: "empty" } };
    }
    const outcome = await this.deps.paste(text);
    if (this.deps.keepAsNotes()) this.keepQuietly({ ...dictation, text });
    if (this.isCurrent(session)) {
      if (outcome.kind === "pasted") this.finish();
      else this.showResult();
    }
    return { success: true, data: outcome };
  }

  private start(held: boolean): void {
    this.session += 1;
    this.enter({ kind: "listening", session: this.session, held });
    // The microphone opens at once, so the first word isn't lost; only the pill waits.
    this.deps.pill.send("start");
    if (held) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.deps.pill.show();
      }, HOLD_SHOW_DELAY_MS);
    } else {
      this.deps.pill.show();
    }
    this.deps.setCancelKey(true);
  }

  private stop(session: number): void {
    this.enter({ kind: "transcribing", session });
    this.deps.pill.send("stop");
    this.timer = setTimeout(() => this.finish(), PILL_TIMEOUT_MS);
  }

  private showResult(): void {
    this.enter({ kind: "showing" });
    this.deps.setCancelKey(false);
    // A hold may end (a blocked microphone) before the pill came up.
    this.deps.pill.show();
    this.timer = setTimeout(() => this.finish(), SHOW_RESULT_MS);
  }

  /**
   * Hides the pill. It also drops whatever it still holds (a recording, a
   * reply on its way), so it comes back blank: its page can't tell it was
   * hidden, since it runs unthrottled and always counts as visible.
   */
  private finish(): void {
    this.enter({ kind: "idle" });
    this.deps.setCancelKey(false);
    this.deps.pill.send("cancel");
    this.deps.pill.hide();
  }

  private enter(phase: Phase): void {
    this.clearTimer();
    this.phase = phase;
  }

  private isCurrent(session: number): boolean {
    return (this.phase.kind === "listening" || this.phase.kind === "transcribing") && this.phase.session === session;
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Keeping the note is a convenience: a failure never undoes the paste. Never logs the text. */
  private keepQuietly(dictation: Dictation): void {
    this.deps.keep(dictation).catch((error: Error) => {
      console.error("[dictation] couldn't keep it as a note:", error.message);
    });
  }
}
