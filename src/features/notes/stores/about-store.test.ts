import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAboutStore } from "@/features/notes/stores/about-store";
import type { DesktopApi } from "@shared/types/desktop-api";
import type { Result } from "@shared/types/result";
import type { UpdateCheck } from "@shared/types/about";

let checkResult: Result<UpdateCheck>;
let checkCalls: number;

function fakeDesktop(): Partial<DesktopApi> {
  return {
    getAppInfo: async () => ({ success: true, data: { version: "1.0.0", system: "macOS 15 (arm64)" } }),
    checkForUpdates: async () => {
      checkCalls += 1;
      return checkResult;
    },
  };
}

beforeEach(() => {
  checkCalls = 0;
  checkResult = { success: true, data: { kind: "latest" } };
  useAboutStore.setState(useAboutStore.getInitialState());
  vi.stubGlobal("window", { desktop: fakeDesktop() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("about-store check for updates", () => {
  it("show never starts a check", async () => {
    useAboutStore.getState().show();
    await vi.waitFor(() => expect(useAboutStore.getState().info).not.toBeNull());
    expect(checkCalls).toBe(0);
    expect(useAboutStore.getState().update).toEqual({ kind: "idle" });
  });

  it("goes through checking to the result", async () => {
    checkResult = { success: true, data: { kind: "available", version: "2.0.0" } };
    const pending = useAboutStore.getState().checkForUpdates();
    expect(useAboutStore.getState().update).toEqual({ kind: "checking" });
    await pending;
    expect(useAboutStore.getState().update).toEqual({ kind: "available", version: "2.0.0" });
  });

  it("keeps a failure as an error message", async () => {
    checkResult = { success: false, error: "Couldn't check for updates. Check your internet connection, then try again." };
    await useAboutStore.getState().checkForUpdates();
    expect(useAboutStore.getState().update).toEqual({
      kind: "error",
      message: "Couldn't check for updates. Check your internet connection, then try again.",
    });
  });

  it("ignores a second click while checking", async () => {
    let resolveCheck!: (value: Result<UpdateCheck>) => void;
    const deferred = new Promise<Result<UpdateCheck>>((resolve) => {
      resolveCheck = resolve;
    });
    vi.stubGlobal("window", {
      desktop: {
        ...fakeDesktop(),
        checkForUpdates: async () => {
          checkCalls += 1;
          return deferred;
        },
      },
    });

    const first = useAboutStore.getState().checkForUpdates();
    const second = useAboutStore.getState().checkForUpdates();
    expect(checkCalls).toBe(1);
    resolveCheck({ success: true, data: { kind: "latest" } });
    await Promise.all([first, second]);
    expect(useAboutStore.getState().update).toEqual({ kind: "latest" });
  });

  it("reopening the dialog clears an old result", async () => {
    useAboutStore.setState({ update: { kind: "available", version: "9.0.0" }, info: { version: "1.0.0", system: "macOS" } });
    useAboutStore.getState().show();
    expect(useAboutStore.getState().update).toEqual({ kind: "idle" });
  });
});
