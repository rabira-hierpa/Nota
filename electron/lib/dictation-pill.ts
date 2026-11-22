import { BrowserWindow, screen } from "electron";
import type { BrowserWindowConstructorOptions } from "electron";
import { PILL_SIZE, pillBounds } from "@main/lib/pill-bounds";
import type { DictationPill } from "@main/lib/system-dictation";
import { isTrustedUrl } from "@main/lib/trusted-origin";
import { PILL_CHANNEL } from "@shared/ipc-channels";
import type { PillCommand } from "@shared/types/system-dictation";

interface PillWindowOptions {
  /** The pill's page: /dictation on the app's own origin. */
  url: string;
  preload: string;
  trustedOrigin: string;
}

/**
 * macOS: a non-activating panel, so neither showing it nor clicking it brings
 * Nota forward. Windows: a tool window, kept out of Alt+Tab.
 */
function platformWindowType(): Pick<BrowserWindowConstructorOptions, "type"> {
  if (process.platform === "darwin") return { type: "panel" };
  if (process.platform === "win32") return { type: "toolbar" };
  return {};
}

/**
 * The dictation pill: a small window that floats over every app, full-screen
 * ones too, and never takes focus, so the app the user types in keeps its
 * cursor. It is made ahead of time and kept hidden, so the microphone opens
 * the moment the shortcut is pressed. Commands sent before its page has
 * loaded wait for it.
 */
export class DictationPillWindow implements DictationPill {
  private window: BrowserWindow | null = null;
  private ready = false;
  private queued: PillCommand[] = [];

  constructor(private readonly options: PillWindowOptions) {}

  /** Loads the pill ahead of the first dictation. */
  prepare(): void {
    this.ensure();
  }

  /** Shows it on the screen with the pointer; once up, it stays where it is. */
  show(): void {
    const window = this.ensure();
    if (window.isVisible()) return;
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    window.setBounds(pillBounds(workArea));
    window.showInactive();
  }

  hide(): void {
    this.window?.hide();
  }

  send(command: PillCommand): void {
    const window = this.ensure();
    if (this.ready) window.webContents.send(PILL_CHANNEL, command);
    else this.queued.push(command);
  }

  destroy(): void {
    this.window?.destroy();
    this.window = null;
  }

  private ensure(): BrowserWindow {
    if (this.window && !this.window.isDestroyed()) return this.window;
    const window = new BrowserWindow({
      ...PILL_SIZE,
      ...platformWindowType(),
      title: "Nota dictation",
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      acceptFirstMouse: true,
      webPreferences: {
        preload: this.options.preload,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        // It listens while hidden behind other apps' focus: never slow its timers down.
        backgroundThrottling: false,
        autoplayPolicy: "no-user-gesture-required",
      },
    });
    window.setAlwaysOnTop(true, "screen-saver");
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event, url) => {
      if (!isTrustedUrl(url, this.options.trustedOrigin)) event.preventDefault();
    });
    window.webContents.on("did-finish-load", () => this.flush());
    window.webContents.on("render-process-gone", () => this.forget(window, true));
    window.on("closed", () => this.forget(window, false));

    this.window = window;
    this.ready = false;
    window.loadURL(this.options.url).catch((error: Error) => {
      console.error("[dictation] the pill failed to load:", error.message);
    });
    return window;
  }

  private flush(): void {
    this.ready = true;
    const queued = this.queued;
    this.queued = [];
    for (const command of queued) this.window?.webContents.send(PILL_CHANNEL, command);
  }

  /** The window or its page is gone; the next dictation makes a new one. */
  private forget(window: BrowserWindow, destroy: boolean): void {
    if (this.window !== window) return;
    this.window = null;
    this.ready = false;
    this.queued = [];
    if (destroy && !window.isDestroyed()) window.destroy();
  }
}
