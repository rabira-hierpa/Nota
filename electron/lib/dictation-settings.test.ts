import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DictationSettings } from "@main/lib/dictation-settings";
import { DEFAULT_SYSTEM_DICTATION } from "@shared/schemas/system-dictation";
import type { SystemDictationSettings } from "@shared/types/system-dictation";

let dir: string;
let file: string;
let held: (string | null)[];
let taken: Set<string>;
let changes: SystemDictationSettings[];

function settings(): DictationSettings {
  return new DictationSettings(
    file,
    (accelerator) => {
      if (accelerator && taken.has(accelerator)) return false;
      held.push(accelerator);
      return true;
    },
    (next) => changes.push(next),
  );
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "nota-dictation-"));
  file = path.join(dir, "dictation.json");
  held = [];
  taken = new Set();
  changes = [];
});

afterEach(() => rm(dir, { recursive: true, force: true }));

describe("DictationSettings", () => {
  it("starts on, with the default shortcut, and registers it", async () => {
    const subject = settings();
    await subject.load();
    expect(subject.get()).toEqual(DEFAULT_SYSTEM_DICTATION);
    expect(held).toEqual(["CmdOrCtrl+Shift+Space"]);
    expect(changes).toEqual([DEFAULT_SYSTEM_DICTATION]);
  });

  it("saves new settings and reads them back after a relaunch", async () => {
    const next = { enabled: true, holdKey: "RightOption", accelerator: "Ctrl+Alt+D", keepAsNotes: true } as const;
    expect(await settings().update(next)).toBe(true);
    const relaunched = settings();
    await relaunched.load();
    expect(relaunched.get()).toEqual(next);
  });

  it("registers no shortcut while turned off", async () => {
    await settings().update({ ...DEFAULT_SYSTEM_DICTATION, enabled: false });
    expect(held).toEqual([null]);
  });

  it("changes nothing when another app holds the new shortcut", async () => {
    taken.add("Alt+F2");
    const subject = settings();
    await subject.load();
    expect(await subject.update({ ...DEFAULT_SYSTEM_DICTATION, accelerator: "Alt+F2" })).toBe(false);
    expect(subject.get()).toEqual(DEFAULT_SYSTEM_DICTATION);
    await expect(readFile(file, "utf8")).rejects.toThrow();
  });

  it("falls back to the defaults when the file is damaged or holds a bad shortcut", async () => {
    await writeFile(file, "{ not json", "utf8");
    const damaged = settings();
    await damaged.load();
    expect(damaged.get()).toEqual(DEFAULT_SYSTEM_DICTATION);
    await writeFile(file, JSON.stringify({ ...DEFAULT_SYSTEM_DICTATION, accelerator: "A" }), "utf8");
    const bad = settings();
    await bad.load();
    expect(bad.get()).toEqual(DEFAULT_SYSTEM_DICTATION);
  });

  it("gives a file from before hold-to-talk the fn key, and keeps the rest of it", async () => {
    await writeFile(file, JSON.stringify({ enabled: true, accelerator: "Ctrl+Alt+D", keepAsNotes: true }), "utf8");
    const older = settings();
    await older.load();
    expect(older.get()).toEqual({ enabled: true, holdKey: "Fn", accelerator: "Ctrl+Alt+D", keepAsNotes: true });
  });

  it("keeps no key to hold when the user chose none", async () => {
    await settings().update({ ...DEFAULT_SYSTEM_DICTATION, holdKey: null });
    const relaunched = settings();
    await relaunched.load();
    expect(relaunched.get().holdKey).toBeNull();
  });
});
