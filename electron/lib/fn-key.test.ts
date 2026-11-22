import { describe, expect, it } from "vitest";
import { fnKeyTakenFrom, keyboardSettingsUrl } from "@main/lib/fn-key";

describe("fnKeyTakenFrom", () => {
  it("leaves fn to Nota only when macOS is set to do nothing with it", () => {
    expect(fnKeyTakenFrom("0\n")).toBe(false);
    expect(fnKeyTakenFrom("2\n")).toBe(true);
    expect(fnKeyTakenFrom("3")).toBe(true);
  });

  it("counts a setting never changed as taken: macOS then picks an action itself", () => {
    expect(fnKeyTakenFrom(null)).toBe(true);
  });
});

describe("keyboardSettingsUrl", () => {
  it("opens System Settings' Keyboard page from macOS 13 on, and System Preferences' before", () => {
    expect(keyboardSettingsUrl("26.3.1")).toBe("x-apple.systempreferences:com.apple.Keyboard-Settings.extension");
    expect(keyboardSettingsUrl("13.0")).toBe("x-apple.systempreferences:com.apple.Keyboard-Settings.extension");
    expect(keyboardSettingsUrl("12.7.6")).toBe("x-apple.systempreferences:com.apple.preference.keyboard");
  });
});
