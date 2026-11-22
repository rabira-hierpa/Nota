import { describe, expect, it } from "vitest";
import { pillText } from "@/features/notes/lib/pill-text";
import { am } from "@/lib/i18n/am";
import { en } from "@/lib/i18n/en";
import { DICTATION_ERRORS, HANDLER_ERRORS } from "@shared/messages";

describe("pillText", () => {
  it("says the paste keys of this computer when the text is only copied", () => {
    expect(pillText({ kind: "copied", reason: "failed" }, en, true)).toBe("Copied. Press ⌘V to paste it.");
    expect(pillText({ kind: "copied", reason: "off" }, en, false)).toBe("Copied. Press Ctrl+V to paste it.");
  });

  it("says what pasting needs, when that is why it only copied", () => {
    expect(pillText({ kind: "copied", reason: "permission" }, en, true)).toContain("Accessibility");
    expect(pillText({ kind: "copied", reason: "noTool" }, en, false)).toContain("xdotool");
  });

  it("shows main's English messages in the interface's language", () => {
    expect(pillText({ kind: "error", message: HANDLER_ERRORS.noModel }, am, true)).toBe(am.translate(HANDLER_ERRORS.noModel));
    expect(pillText({ kind: "error", message: DICTATION_ERRORS.shortcutTaken }, en, true)).toBe(DICTATION_ERRORS.shortcutTaken);
  });

  it("is empty while idle, and names each step otherwise", () => {
    expect(pillText({ kind: "idle" }, en, true)).toBe("");
    expect(pillText({ kind: "listening", startedAt: 0 }, am, true)).toBe(am.pill.listening);
    expect(pillText({ kind: "transcribing" }, en, true)).toBe("Transcribing…");
  });
});
