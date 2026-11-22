/** Electron's globalShortcut, as much of it as dictation uses. */
export interface ShortcutRegistry {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

export interface DictationKeyHandlers {
  toggle: () => void;
  cancel: () => void;
}

/** Cancels a dictation from any app; taken from other apps only while one runs. */
export const CANCEL_ACCELERATOR = "Escape";

/**
 * The system-wide keys of dictation: the user's shortcut, which starts and
 * stops it, and Escape, which cancels it while it runs.
 */
export class DictationShortcuts {
  /** The shortcut held with the system right now. */
  private registered: string | null = null;
  /** The shortcut the settings ask for (null: dictation is off). */
  private wanted: string | null = null;
  private paused = false;
  private cancelKey = false;

  constructor(
    private readonly registry: ShortcutRegistry,
    private readonly handlers: DictationKeyHandlers,
  ) {}

  /** Switches to this shortcut (null for none). False, keeping the old one, when another app holds it. */
  use(accelerator: string | null): boolean {
    if (accelerator && accelerator !== this.registered && !this.available(accelerator)) return false;
    this.wanted = accelerator;
    this.sync();
    return true;
  }

  /** Settings is recording a new shortcut: the keys must reach it, not start dictation. */
  pause(paused: boolean): void {
    this.paused = paused;
    this.sync();
  }

  setCancelKey(active: boolean): void {
    if (active === this.cancelKey) return;
    if (active) {
      this.cancelKey = this.registry.register(CANCEL_ACCELERATOR, this.handlers.cancel);
    } else {
      this.registry.unregister(CANCEL_ACCELERATOR);
      this.cancelKey = false;
    }
  }

  dispose(): void {
    this.setCancelKey(false);
    this.wanted = null;
    this.sync();
  }

  /** Holds what should be held: the wanted shortcut, unless paused. */
  private sync(): void {
    const target = this.paused ? null : this.wanted;
    if (target === this.registered) return;
    if (this.registered) this.registry.unregister(this.registered);
    this.registered = target && this.registry.register(target, this.handlers.toggle) ? target : null;
  }

  /** Whether the system lets Nota have this shortcut (another app may hold it). */
  private available(accelerator: string): boolean {
    if (!this.registry.register(accelerator, () => undefined)) return false;
    this.registry.unregister(accelerator);
    return true;
  }
}
