import { create } from "zustand";
import { selectedModel, useEngineStore } from "@/features/notes/stores/engine-store";
import { invokeDesktop } from "@/lib/desktop";
import type { AppInfo, FeedbackKind, LinkId } from "@shared/types/about";

interface AboutStore {
  open: boolean;
  /** The version and system, once main has told them. */
  info: AppInfo | null;
  /** Opens the dialog, asking main for the version the first time. */
  show: () => void;
  close: () => void;
  openLink: (link: LinkId) => Promise<void>;
  /** A new GitHub issue in the browser, with the version, system and speech model filled in. */
  sendFeedback: (kind: FeedbackKind) => Promise<void>;
  openLicences: () => Promise<void>;
}

/*
 * Opening a page can only fail when the system has no browser; there is nothing
 * Nota could do about that, so the calls below don't report it.
 */
export const useAboutStore = create<AboutStore>()((set, get) => ({
  open: false,
  info: null,

  show: () => {
    set({ open: true });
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
}));
