import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PasteOutcome } from "@main/lib/paste-text";
import {
  HOLD_SHOW_DELAY_MS,
  PILL_TIMEOUT_MS,
  SHOW_RESULT_MS,
  SystemDictation,
  TOGGLE_DEBOUNCE_MS,
} from "@main/lib/system-dictation";
import type { Dictation } from "@main/lib/system-dictation";
import { HANDLER_ERRORS } from "@shared/messages";
import type { Result } from "@shared/types/result";
import type { PillCommand } from "@shared/types/system-dictation";

const audio = new Uint8Array(32_044);
const spoken = { audio, model: "hohe" as const };

let events: string[];
let pasteOutcome: PasteOutcome;
let pasted: string[];
let kept: Dictation[];
let keepAsNotes: boolean;
let clock: number;

function dictation(): SystemDictation {
  return new SystemDictation(
    {
      pill: {
        show: () => events.push("show"),
        hide: () => events.push("hide"),
        send: (command: PillCommand) => events.push(command),
      },
      setCancelKey: (active) => events.push(active ? "escape on" : "escape off"),
      paste: async (text) => {
        pasted.push(text);
        return pasteOutcome;
      },
      keepAsNotes: () => keepAsNotes,
      keep: async (kept_) => {
        kept.push(kept_);
      },
    },
    () => clock,
  );
}

/** Presses the shortcut, as a person would: not twice within a blink. */
function press(subject: SystemDictation): void {
  clock += TOGGLE_DEBOUNCE_MS;
  subject.toggle();
}

const says = (text: string) => async (): Promise<Result<string>> => ({ success: true, data: text });

beforeEach(() => {
  vi.useFakeTimers();
  events = [];
  pasteOutcome = { kind: "pasted" };
  pasted = [];
  kept = [];
  keepAsNotes = false;
  clock = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SystemDictation", () => {
  it("listens on the first press and asks the pill for the recording on the second", () => {
    const subject = dictation();
    press(subject);
    expect(subject.state).toBe("listening");
    expect(events).toEqual(["start", "show", "escape on"]);
    press(subject);
    expect(subject.state).toBe("transcribing");
    expect(events.slice(3)).toEqual(["stop"]);
  });

  it("counts a held shortcut's repeats as one press", () => {
    const subject = dictation();
    press(subject);
    clock += TOGGLE_DEBOUNCE_MS / 2;
    subject.toggle();
    expect(subject.state).toBe("listening");
  });

  it("pastes the trimmed text, then clears the pill and hides it", async () => {
    const subject = dictation();
    press(subject);
    press(subject);
    const result = await subject.submit(spoken, says("  ሰላም ዓለም።  "));
    expect(result).toEqual({ success: true, data: { kind: "pasted" } });
    expect(pasted).toEqual(["ሰላም ዓለም።"]);
    expect(subject.state).toBe("idle");
    expect(events.slice(-3)).toEqual(["escape off", "cancel", "hide"]);
  });

  it("takes a recording the pill sends by itself (it reached the length limit)", async () => {
    const subject = dictation();
    press(subject);
    expect(await subject.submit(spoken, says("ሰላም"))).toEqual({ success: true, data: { kind: "pasted" } });
  });

  it("keeps the dictation as a voice note when asked to, and not otherwise", async () => {
    const subject = dictation();
    press(subject);
    await subject.submit(spoken, says("አንድ"));
    keepAsNotes = true;
    press(subject);
    await subject.submit(spoken, says("ሁለት"));
    await vi.runAllTimersAsync();
    expect(kept).toEqual([{ audio, model: "hohe", text: "ሁለት" }]);
  });

  it("shows for a moment that the text was only copied, then hides", async () => {
    pasteOutcome = { kind: "copied", reason: "permission" };
    const subject = dictation();
    press(subject);
    expect(await subject.submit(spoken, says("ሰላም"))).toEqual({
      success: true,
      data: { kind: "copied", reason: "permission" },
    });
    expect(subject.state).toBe("showing");
    expect(events).not.toContain("hide");
    vi.advanceTimersByTime(SHOW_RESULT_MS);
    expect(subject.state).toBe("idle");
    expect(events.slice(-2)).toEqual(["cancel", "hide"]);
  });

  it("pastes nothing when no words were heard, and says so", async () => {
    const subject = dictation();
    press(subject);
    expect(await subject.submit(spoken, says(" "))).toEqual({ success: true, data: { kind: "empty" } });
    expect(pasted).toEqual([]);
    expect(subject.state).toBe("showing");
  });

  it("passes a model's failure on for the pill to show", async () => {
    const subject = dictation();
    press(subject);
    const failure = { success: false as const, error: "Hohe stopped unexpectedly. Try again." };
    expect(await subject.submit(spoken, async () => failure)).toEqual(failure);
    expect(subject.state).toBe("showing");
  });

  it("drops the text when cancelled while the model was still working", async () => {
    const subject = dictation();
    press(subject);
    press(subject);
    let finish: (result: Result<string>) => void = () => undefined;
    const pending = subject.submit(spoken, () => new Promise((resolve) => (finish = resolve)));
    subject.cancel();
    finish({ success: true, data: "ሰላም" });
    expect(await pending).toEqual({ success: true, data: { kind: "cancelled" } });
    expect(pasted).toEqual([]);
    expect(subject.state).toBe("idle");
  });

  it("tells the pill to drop the recording when cancelled while listening", async () => {
    const subject = dictation();
    press(subject);
    subject.cancel();
    expect(events.slice(3)).toEqual(["escape off", "cancel", "hide"]);
    expect(await subject.submit(spoken, says("ሰላም"))).toEqual({ success: true, data: { kind: "cancelled" } });
  });

  it("does nothing when cancelled with no dictation running", () => {
    const subject = dictation();
    subject.cancel();
    expect(events).toEqual([]);
  });

  it("ignores the shortcut while transcribing, and starts again while a result shows", async () => {
    pasteOutcome = { kind: "copied", reason: "noTool" };
    const subject = dictation();
    press(subject);
    press(subject);
    press(subject);
    expect(subject.state).toBe("transcribing");
    await subject.submit(spoken, says("ሰላም"));
    press(subject);
    expect(subject.state).toBe("listening");
    vi.advanceTimersByTime(SHOW_RESULT_MS);
    expect(subject.state).toBe("listening");
  });

  it("gives up on a pill that never sends its recording", () => {
    const subject = dictation();
    press(subject);
    press(subject);
    vi.advanceTimersByTime(PILL_TIMEOUT_MS);
    expect(subject.state).toBe("idle");
    expect(events.at(-1)).toBe("hide");
  });

  it("hides at once when the pill has nothing to send, or after showing why", () => {
    const subject = dictation();
    press(subject);
    press(subject);
    subject.abandon(false);
    expect(subject.state).toBe("idle");
    press(subject);
    subject.abandon(true);
    expect(subject.state).toBe("showing");
  });

  it("listens while the key is held, showing the pill after a moment, and transcribes when it is let go", () => {
    const subject = dictation();
    subject.holdDown();
    expect(subject.state).toBe("listening");
    expect(events).toEqual(["start", "escape on"]);
    vi.advanceTimersByTime(HOLD_SHOW_DELAY_MS);
    expect(events).toEqual(["start", "escape on", "show"]);
    subject.holdUp();
    expect(subject.state).toBe("transcribing");
    expect(events.at(-1)).toBe("stop");
  });

  it("never shows the pill for a tap of the key", () => {
    const subject = dictation();
    subject.holdDown();
    subject.holdUp();
    subject.abandon(false);
    vi.advanceTimersByTime(HOLD_SHOW_DELAY_MS);
    expect(subject.state).toBe("idle");
    expect(events).not.toContain("show");
  });

  it("drops it when another key joins the held one (fn+←)", () => {
    const subject = dictation();
    subject.holdDown();
    subject.holdInterrupted();
    expect(subject.state).toBe("idle");
    expect(events.slice(-3)).toEqual(["escape off", "cancel", "hide"]);
  });

  it("shows a problem even when the hold ended before the pill came up", () => {
    const subject = dictation();
    subject.holdDown();
    subject.abandon(true);
    expect(subject.state).toBe("showing");
    expect(events).toContain("show");
  });

  it("keeps the shortcut's dictation going while a key is held and let go, and lets the shortcut stop a held one", () => {
    const subject = dictation();
    press(subject);
    subject.holdDown();
    subject.holdUp();
    subject.holdInterrupted();
    expect(subject.state).toBe("listening");
    press(subject);
    expect(subject.state).toBe("transcribing");

    const held = dictation();
    held.holdDown();
    press(held);
    expect(held.state).toBe("transcribing");
    held.holdUp();
    expect(events.filter((event) => event === "stop")).toHaveLength(2);
  });

  it("answers a failure it didn't expect with a generic message, and recovers", async () => {
    const subject = dictation();
    press(subject);
    const result = await subject.submit(spoken, async () => {
      throw new Error("boom");
    });
    expect(result).toEqual({ success: false, error: HANDLER_ERRORS.generic });
    expect(subject.state).toBe("showing");
  });
});
