import { create } from "zustand";
import { selectedModel, useEngineStore } from "@/features/notes/stores/engine-store";
import { invokeDesktop } from "@/lib/desktop";
import type { AppInfo, FeedbackKind, LinkId, UpdateCheck } from "@shared/types/about";

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "error"; message: string }
  | UpdateCheck;

interface AboutStore {
  open: boolean;
  /** The version and system, once main has told them. */
  info: AppInfo | null;
  update: UpdateState;
  /** Opens the dialog, asking main for the version the first time. */
  show: () => void;
  close: () => void;
  openLink: (link: LinkId) => Promise<void>;
  /** A new GitHub issue in the browser, with the version, system and speech model filled in. */
  sendFeedback: (kind: FeedbackKind) => Promise<void>;
  openLicences: () => Promise<void>;
  checkForUpdates: () => Promise<void>;
}

/*
 * Opening a page can only fail when the system has no browser; there is nothing
 * Nota could do about that, so the calls that open pages don't report it.
 */
export const useAboutStore = create<AboutStore>()((set, get) => ({
  open: false,
  info: null,
  update: { kind: "idle" },

  show: () => {
    set((state) => ({
      open: true,
      update: state.update.kind === "checking" ? state.update : { kind: "idle" },
    }));
    if (get().info) return;
    void invokeDesktop((api) => api.getAppInfo()).then((result) => {
      if (result.success) set({ info: result.data });
    });
  },
  close: () => set({ open: false }),
  openLink: async (link) => {
    await invokeDesktop((api) => api.openLink({ link }));
  },
  sendFeedback: async (kind) => {
    const model = selectedModel(useEngineStore.getState())?.model;
    await invokeDesktop((api) => api.openFeedback(model ? { kind, model } : { kind }));
  },
  openLicences: async () => {
    await invokeDesktop((api) => api.openLicences());
  },
  checkForUpdates: async () => {
    if (get().update.kind === "checking") return;
    set({ update: { kind: "checking" } });
    const result = await invokeDesktop((api) => api.checkForUpdates());
    set({
      update: result.success ? result.data : { kind: "error", message: result.error },
    });
  },
}));
