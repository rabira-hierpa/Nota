/**
 * What macOS does when the 🌐 fn key is pressed: System Settings → Keyboard →
 * "Press 🌐 key to", stored as AppleFnUsageType in com.apple.HIToolbox
 * (0 Do Nothing, 1 Change Input Source, 2 Show Emoji & Symbols, 3 Start
 * Dictation). Unless it is "Do Nothing", letting go of fn after dictating
 * would also do that, so Settings says how to turn it off.
 */
export function fnKeyTakenFrom(usage: string | null): boolean {
  // Unset, macOS picks an action of its own.
  return usage?.trim() !== "0";
}

/** System Settings' Keyboard page: its address changed with macOS 13's System Settings. */
export function keyboardSettingsUrl(macosVersion: string): string {
  const major = Number.parseInt(macosVersion, 10);
  return major >= 13
    ? "x-apple.systempreferences:com.apple.Keyboard-Settings.extension"
    : "x-apple.systempreferences:com.apple.preference.keyboard";
}
