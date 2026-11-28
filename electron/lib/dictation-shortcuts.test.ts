import { beforeEach, describe, expect, it, vi } from "vitest";
import { CANCEL_ACCELERATOR, DictationShortcuts } from "@main/lib/dictation-shortcuts";
import type { ShortcutRegistry } from "@main/lib/dictation-shortcuts";

/** The system's shortcuts: some held by other apps, the rest Nota's to take. */
function fakeRegistry(heldElsewhere: string[] = []) {
  const held = new Map<string, () => void>();
  const registry: ShortcutRegistry = {
    register: (accelerator, callback) => {
      if (heldElsewhere.includes(accelerator) || held.has(accelerator)) return false;
      held.set(accelerator, callback);
      return true;
    },
    unregister: (accelerator) => void held.delete(accelerator),
  };
  return { registry, held, press: (accelerator: string) => held.get(accelerator)?.() };
}

const handlers = { toggle: vi.fn(), cancel: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DictationShortcuts", () => {
  it("holds the chosen shortcut and moves to a new one", () => {
    const system = fakeRegistry();
    const keys = new DictationShortcuts(system.registry, handlers);
    expect(keys.use("CmdOrCtrl+Shift+Space")).toBe(true);
    system.press("CmdOrCtrl+Shift+Space");
    expect(handlers.toggle).toHaveBeenCalledTimes(1);
    expect(keys.use("Ctrl+Alt+D")).toBe(true);
    expect([...system.held.keys()]).toEqual(["Ctrl+Alt+D"]);
  });

  it("keeps the old shortcut when another app holds the new one", () => {
    const system = fakeRegistry(["Alt+F2"]);
    const keys = new DictationShortcuts(system.registry, handlers);
    keys.use("CmdOrCtrl+Shift+Space");
    expect(keys.use("Alt+F2")).toBe(false);
    expect([...system.held.keys()]).toEqual(["CmdOrCtrl+Shift+Space"]);
  });

  it("lets go of every key when dictation is turned off", () => {
    const system = fakeRegistry();
    const keys = new DictationShortcuts(system.registry, handlers);
    keys.use("CmdOrCtrl+Shift+Space");
    keys.use(null);
    expect(system.held.size).toBe(0);
  });

  it("lets go while Settings records a new shortcut, and takes it back after", () => {
    const system = fakeRegistry();
    const keys = new DictationShortcuts(system.registry, handlers);
    keys.use("CmdOrCtrl+Shift+Space");
    keys.pause(true);
    expect(system.held.size).toBe(0);
    expect(keys.use("Ctrl+Alt+D")).toBe(true);
    expect(system.held.size).toBe(0);
    keys.pause(false);
    expect([...system.held.keys()]).toEqual(["Ctrl+Alt+D"]);
  });

  it("takes Escape from other apps only while dictation runs", () => {
    const system = fakeRegistry();
    const keys = new DictationShortcuts(system.registry, handlers);
    keys.setCancelKey(true);
    system.press(CANCEL_ACCELERATOR);
    expect(handlers.cancel).toHaveBeenCalledTimes(1);
    keys.setCancelKey(false);
    expect(system.held.has(CANCEL_ACCELERATOR)).toBe(false);
  });

  it("lets go of everything when the app quits", () => {
    const system = fakeRegistry();
    const keys = new DictationShortcuts(system.registry, handlers);
    keys.use("CmdOrCtrl+Shift+Space");
    keys.setCancelKey(true);
    keys.dispose();
    expect(system.held.size).toBe(0);
  });
});
