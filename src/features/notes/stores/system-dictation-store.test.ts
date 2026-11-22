import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSystemDictationStore } from "@/features/notes/stores/system-dictation-store";
import { DEFAULT_SYSTEM_DICTATION } from "@shared/schemas/system-dictation";
import { DICTATION_ERRORS } from "@shared/messages";
import type { DesktopApi } from "@shared/types/desktop-api";
import type { Result } from "@shared/types/result";
import type { SystemDictationSettings, SystemDictationStatus } from "@shared/types/system-dictation";

const access = { paste: "ready", hold: "ready", fnKeyTaken: false } as const;
const status: SystemDictationStatus = { settings: DEFAULT_SYSTEM_DICTATION, ...access };

let saved: SystemDictationSettings[];
/** Main's answer to a change; a promise holds it back. */
let reply: (settings: SystemDictationSettings) => Promise<Result<SystemDictationStatus>>;

function fakeDesktop(): Partial<DesktopApi> {
  return {
    getSystemDictation: async () => ({ success: true, data: status }),
    setSystemDictation: (settings) => {
      saved.push(settings);
      return reply(settings);
    },
  };
}

beforeEach(() => {
  saved = [];
  reply = async (settings) => ({ success: true, data: { settings, ...access } });
  useSystemDictationStore.setState(useSystemDictationStore.getInitialState());
  vi.stubGlobal("window", { desktop: fakeDesktop() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the dictation settings", () => {
  it("show a change at once, before main has saved it", async () => {
    await useSystemDictationStore.getState().load();
    let answer: (result: Result<SystemDictationStatus>) => void = () => undefined;
    reply = () => new Promise((resolve) => (answer = resolve));
    const pending = useSystemDictationStore.getState().update({ keepAsNotes: true, holdKey: "RightOption" });
    expect(useSystemDictationStore.getState().status?.settings).toMatchObject({ keepAsNotes: true, holdKey: "RightOption" });
    expect(saved).toEqual([{ ...DEFAULT_SYSTEM_DICTATION, keepAsNotes: true, holdKey: "RightOption" }]);
    answer({ success: true, data: { settings: saved[0] ?? DEFAULT_SYSTEM_DICTATION, ...access } });
    await pending;
    expect(useSystemDictationStore.getState().error).toBeNull();
  });

  it("go back to what holds, and say why, when main refuses the shortcut", async () => {
    await useSystemDictationStore.getState().load();
    reply = async () => ({ success: false, error: DICTATION_ERRORS.shortcutTaken });
    await useSystemDictationStore.getState().update({ accelerator: "Alt+F2" });
    expect(useSystemDictationStore.getState().status).toEqual(status);
    expect(useSystemDictationStore.getState().error).toBe(DICTATION_ERRORS.shortcutTaken);
  });
});
