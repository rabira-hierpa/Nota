import { describe, expect, it } from "vitest";
import { KEYMAP } from "@shared/keymap";
import { DEFAULT_DICTATION_ACCELERATOR, isDictationAccelerator } from "@shared/schemas/system-dictation";

describe("isDictationAccelerator", () => {
  it("takes a key with ⌘/Ctrl, Alt or Super", () => {
    for (const accelerator of ["CmdOrCtrl+Shift+Space", "Ctrl+Alt+D", "Alt+Space", "Super+1", "CmdOrCtrl+.", "Ctrl+`"]) {
      expect(isDictationAccelerator(accelerator), accelerator).toBe(true);
    }
  });

  it("takes a function key on its own", () => {
    expect(isDictationAccelerator("F5")).toBe(true);
    expect(isDictationAccelerator("Shift+F13")).toBe(true);
  });

  it("refuses keys that would take ordinary typing away from every app", () => {
    for (const accelerator of ["A", "Shift+A", "Space", "Shift+Space", "Escape", ""]) {
      expect(isDictationAccelerator(accelerator), accelerator).toBe(false);
    }
  });

  it("refuses unknown modifiers, repeats and anything that isn't one key", () => {
    for (const accelerator of ["Hyper+A", "Ctrl+Ctrl+A", "Ctrl+Alt", "Ctrl+AB", "Ctrl+F25", "Ctrl+Plus+A"]) {
      expect(isDictationAccelerator(accelerator), accelerator).toBe(false);
    }
  });

  it("is the default the keymap lists", () => {
    const binding = KEYMAP.find((candidate) => candidate.command === "dictateAnywhere");
    expect(binding).toMatchObject({ accelerator: DEFAULT_DICTATION_ACCELERATOR, global: true });
    expect(isDictationAccelerator(DEFAULT_DICTATION_ACCELERATOR)).toBe(true);
  });
});
