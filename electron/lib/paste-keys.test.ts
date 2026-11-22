import path from "node:path";
import { describe, expect, it } from "vitest";
import { commandOnPath, MAC_PASTE_SCRIPT, pasteRoute, WINDOWS_PASTE_SCRIPT } from "@main/lib/paste-keys";
import type { PasteEnvironment } from "@main/lib/paste-keys";

function environment(overrides: Partial<PasteEnvironment> = {}): PasteEnvironment {
  return { platform: "darwin", env: {}, trusted: () => true, hasCommand: () => false, ...overrides };
}

describe("pasteRoute", () => {
  it("posts ⌘V through JavaScript for Automation on a Mac Nota may control", () => {
    expect(pasteRoute(environment())).toEqual({
      kind: "keys",
      keystroke: { command: "osascript", args: ["-l", "JavaScript", "-e", MAC_PASTE_SCRIPT] },
    });
    expect(MAC_PASTE_SCRIPT).toContain("CGEventPost");
    expect(MAC_PASTE_SCRIPT).toContain("kCGEventFlagMaskCommand");
  });

  it("needs the Accessibility permission on a Mac that hasn't given it", () => {
    expect(pasteRoute(environment({ trusted: () => false }))).toEqual({ kind: "needsPermission" });
  });

  it("presses Ctrl+V through SendInput on Windows", () => {
    const route = pasteRoute(environment({ platform: "win32" }));
    expect(route).toEqual({
      kind: "keys",
      keystroke: {
        command: "powershell.exe",
        args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WINDOWS_PASTE_SCRIPT],
      },
    });
    expect(WINDOWS_PASTE_SCRIPT).toContain("SendWait('^v')");
  });

  it("uses xdotool on X11", () => {
    const route = pasteRoute(
      environment({ platform: "linux", env: { XDG_SESSION_TYPE: "x11", DISPLAY: ":0" }, hasCommand: (name) => name === "xdotool" }),
    );
    expect(route).toEqual({ kind: "keys", keystroke: { command: "xdotool", args: ["key", "--clearmodifiers", "ctrl+v"] } });
  });

  it("prefers wtype, then ydotool, on Wayland, and never xdotool there", () => {
    const wayland = { XDG_SESSION_TYPE: "wayland", WAYLAND_DISPLAY: "wayland-0", DISPLAY: ":0" };
    const installed = (names: string[]) => (name: string) => names.includes(name);
    const route = (names: string[]) => pasteRoute(environment({ platform: "linux", env: wayland, hasCommand: installed(names) }));
    expect(route(["wtype", "ydotool"])).toMatchObject({ keystroke: { command: "wtype", args: ["-M", "ctrl", "v", "-m", "ctrl"] } });
    expect(route(["ydotool", "xdotool"])).toMatchObject({ keystroke: { command: "ydotool", args: ["key", "29:1", "47:1", "47:0", "29:0"] } });
    expect(route(["xdotool"])).toEqual({ kind: "needsTool" });
  });

  it("needs a tool on Linux when none is installed", () => {
    expect(pasteRoute(environment({ platform: "linux", env: { DISPLAY: ":0" } }))).toEqual({ kind: "needsTool" });
  });

  it("only copies when pasting is turned off (e2e tests), whatever the system", () => {
    expect(pasteRoute(environment({ env: { NOTA_PASTE: "off" } }))).toEqual({ kind: "off" });
  });
});

describe("commandOnPath", () => {
  const bin = path.join(path.sep, "usr", "bin");
  const local = path.join(path.sep, "usr", "local", "bin");
  const searchPath = [bin, "", local].join(path.delimiter);

  it("finds a program in any of PATH's folders", () => {
    const found = commandOnPath("xdotool", searchPath, (file) => file === path.join(local, "xdotool"));
    expect(found).toBe(true);
  });

  it("finds nothing with no PATH, or when nothing matches", () => {
    expect(commandOnPath("wtype", undefined, () => true)).toBe(false);
    expect(commandOnPath("wtype", searchPath, () => false)).toBe(false);
  });
});
