import { create } from "zustand";
import { invokeDesktop } from "@/lib/desktop";
import type { SystemDictationSettings, SystemDictationStatus } from "@shared/types/system-dictation";

interface SystemDictationStore {
  /** The settings and whether pasting works; null until main has answered. */
  status: SystemDictationStatus | null;
  /** Why the last change didn't take (another app holds that shortcut), in English from main. */
  error: string | null;
  /** Asks main again (on opening Settings, and when the window comes back: a permission may have changed). */
  load: () => Promise<void>;
  update: (changes: Partial<SystemDictationSettings>) => Promise<void>;
  /** Opens what pasting and holding a key need: the macOS Accessibility settings. */
  requestPermission: () => Promise<void>;
  /** macOS: opens Keyboard settings, to make the 🌐 fn key do nothing of its own. */
  openKeyboardSettings: () => Promise<void>;
  /** Settings is recording a new shortcut: the old one mustn't start dictation meanwhile. */
  pauseShortcut: (paused: boolean) => void;
}

/** Dictation into other apps, as Settings shows it. Main keeps the settings: it needs them before any window exists. */
export const useSystemDictationStore = create<SystemDictationStore>()((set, get) => ({
  status: null,
  error: null,

  load: async () => {
    const result = await invokeDesktop((api) => api.getSystemDictation());
    if (result.success) set({ status: result.data });
  },

  // Optimistic, so a checkbox ticks at once; main may refuse (another app holds the
  // shortcut), and then the settings go back to what holds.
  update: async (changes) => {
    const current = get().status;
    if (!current) return;
    const settings = { ...current.settings, ...changes };
    set({ status: { ...current, settings } });
    const result = await invokeDesktop((api) => api.setSystemDictation(settings));
    set(result.success ? { status: result.data, error: null } : { status: current, error: result.error });
  },

  requestPermission: async () => {
    await invokeDesktop((api) => api.requestPastePermission());
    await get().load();
  },

  // The window's focus coming back reloads the status, once the user has changed it.
  openKeyboardSettings: async () => {
    await invokeDesktop((api) => api.openKeyboardSettings());
  },

  pauseShortcut: (paused) => {
    void invokeDesktop((api) => api.pauseDictationShortcut({ paused }));
  },
}));
