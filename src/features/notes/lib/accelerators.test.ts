import { describe, expect, it } from "vitest";
import { acceleratorFromPress, formatAccelerator, matchesAccelerator } from "@/features/notes/lib/accelerators";
import type { KeyPress } from "@/features/notes/lib/accelerators";
import { KEYMAP } from "@shared/keymap";

const press = (code: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({
  code,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

describe("formatAccelerator", () => {
  it("uses symbols on a Mac and names elsewhere", () => {
    expect(formatAccelerator("CmdOrCtrl+Shift+F", true)).toBe("⌘⇧F");
    expect(formatAccelerator("CmdOrCtrl+Alt+Up", true)).toBe("⌘⌥↑");
    expect(formatAccelerator("CmdOrCtrl+Shift+F", false)).toBe("Ctrl+Shift+F");
  });
});

describe("matchesAccelerator", () => {
  it("matches the physical key with exactly the right modifiers", () => {
    expect(matchesAccelerator(press("KeyF", { metaKey: true, shiftKey: true }), "CmdOrCtrl+Shift+F", true)).toBe(true);
    expect(matchesAccelerator(press("KeyF", { metaKey: true }), "CmdOrCtrl+Shift+F", true)).toBe(false);
    expect(matchesAccelerator(press("KeyF", { ctrlKey: true, shiftKey: true }), "CmdOrCtrl+Shift+F", false)).toBe(true);
    // ⌥ changes the typed character on a Mac, not the key code.
    expect(matchesAccelerator(press("KeyL", { metaKey: true, altKey: true }), "CmdOrCtrl+Alt+L", true)).toBe(true);
    expect(matchesAccelerator(press("Slash", { metaKey: true }), "CmdOrCtrl+/", true)).toBe(true);
  });
});

describe("acceleratorFromPress", () => {
  it("spells ⌘ on a Mac, and Ctrl elsewhere, as CmdOrCtrl", () => {
    expect(acceleratorFromPress(press("Space", { metaKey: true, shiftKey: true }), true)).toBe("CmdOrCtrl+Shift+Space");
    expect(acceleratorFromPress(press("KeyD", { ctrlKey: true, altKey: true }), false)).toBe("CmdOrCtrl+Alt+D");
  });

  it("keeps the Mac's Control, and the Windows key, apart", () => {
    expect(acceleratorFromPress(press("KeyD", { ctrlKey: true, altKey: true }), true)).toBe("Ctrl+Alt+D");
    expect(acceleratorFromPress(press("Digit1", { metaKey: true }), false)).toBe("Super+1");
  });

  it("names punctuation and function keys by their key, whatever ⌥ types", () => {
    expect(acceleratorFromPress(press("Period", { metaKey: true, altKey: true }), true)).toBe("CmdOrCtrl+Alt+.");
    expect(acceleratorFromPress(press("F5"), true)).toBe("F5");
  });

  it("waits while only modifiers are down, and refuses keys a shortcut can't use", () => {
    expect(acceleratorFromPress(press("ShiftLeft", { shiftKey: true }), true)).toBeNull();
    expect(acceleratorFromPress(press("ArrowUp", { metaKey: true }), true)).toBeNull();
  });
});

describe("KEYMAP", () => {
  it("never gives two commands the same keys", () => {
    const keys = KEYMAP.map((binding) => binding.accelerator);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
