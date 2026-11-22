import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { z } from "zod";
import type { HoldAccess, HoldKey } from "@shared/types/system-dictation";

/**
 * Each key's macOS key code, and the bit it sets in an event's flags while
 * down: fn's own flag, or the device bit of a right-hand modifier (so a left
 * ⌘ held at the same time doesn't count). Passed to the key listener.
 */
export const HOLD_KEYS: Readonly<Record<HoldKey, { code: number; mask: number }>> = {
  Fn: { code: 63, mask: 0x80_0000 },
  RightCommand: { code: 54, mask: 0x10 },
  RightOption: { code: 61, mask: 0x40 },
  RightControl: { code: 62, mask: 0x2000 },
  RightShift: { code: 60, mask: 0x4 },
};

/** What the key listener says, one word a line (electron/native/key-listener.swift). */
const listenerLineSchema = z.enum(["ready", "needs-permission", "down", "up", "other"]);

/** A running key listener, as much of it as Nota uses. */
export interface ListenerProcess {
  onLine(listener: (line: string) => void): void;
  /** It exited, or never started. */
  onExit(listener: () => void): void;
  stop(): void;
}

export type StartListener = (args: readonly string[]) => ListenerProcess;

export interface HoldKeyHandlers {
  /** The key went down: start listening. */
  down(): void;
  /** It came back up: transcribe. */
  up(): void;
  /** Another key was pressed while it was held: a combination (fn+←), not dictation. */
  interrupted(): void;
}

/** A listener that keeps stopping is given up on after this many tries in a row. */
export const MAX_RESTARTS = 3;
export const RESTART_DELAY_MS = 1000;

/**
 * Hold-to-talk on macOS: runs Nota's key listener for the chosen key and
 * passes on when it goes down and up. Without the listener (other systems,
 * or a build without Xcode's tools) holding a key is unavailable.
 */
export class HoldKeyListener {
  private key: HoldKey | null = null;
  private process: ListenerProcess | null = null;
  private access: HoldAccess;
  private held = false;
  private restarts = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly start: StartListener | null,
    private readonly handlers: HoldKeyHandlers,
  ) {
    this.access = start ? "needsPermission" : "unavailable";
  }

  /** Whether holding a key works: needs permission until the listener says it is listening. */
  get status(): HoldAccess {
    return this.access;
  }

  /** Watches this key (null: none). */
  watch(key: HoldKey | null): void {
    if (key === this.key) return;
    this.key = key;
    this.stopListener();
    this.restarts = 0;
    if (key) this.startListener();
  }

  dispose(): void {
    this.key = null;
    this.stopListener();
  }

  private startListener(): void {
    if (!this.start || !this.key) return;
    const { code, mask } = HOLD_KEYS[this.key];
    const listener = this.start([String(code), String(mask)]);
    this.process = listener;
    listener.onLine((line) => {
      if (this.process === listener) this.receive(line);
    });
    listener.onExit(() => {
      if (this.process === listener) this.lost();
    });
  }

  private stopListener(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const listener = this.process;
    this.process = null;
    listener?.stop();
    this.letGo();
  }

  private receive(line: string): void {
    const parsed = listenerLineSchema.safeParse(line.trim());
    if (!parsed.success) return;
    switch (parsed.data) {
      case "ready":
        this.access = "ready";
        this.restarts = 0;
        break;
      case "needs-permission":
        this.access = "needsPermission";
        break;
      case "down":
        this.held = true;
        this.handlers.down();
        break;
      case "up":
        this.letGo();
        break;
      case "other":
        if (this.held) this.handlers.interrupted();
        break;
    }
  }

  /** The key came up, or the listener went away while it was held: what was said still counts. */
  private letGo(): void {
    if (!this.held) return;
    this.held = false;
    this.handlers.up();
  }

  private lost(): void {
    this.process = null;
    this.letGo();
    if (this.restarts >= MAX_RESTARTS) {
      console.error("[dictation] the key listener keeps stopping; holding a key is off until Nota restarts");
      this.access = "unavailable";
      return;
    }
    this.restarts += 1;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.startListener();
    }, RESTART_DELAY_MS * this.restarts);
  }
}

/** Runs the key listener binary; its standard input stays open, since it quits when that closes. */
export function spawnKeyListener(binary: string): StartListener {
  return (args) => {
    const child = spawn(binary, args, { stdio: ["pipe", "pipe", "ignore"] });
    const lines = createInterface({ input: child.stdout });
    let exited = false;
    return {
      onLine: (listener) => lines.on("line", listener),
      onExit: (listener) => {
        const once = () => {
          if (exited) return;
          exited = true;
          listener();
        };
        child.once("exit", once);
        child.once("error", (error) => {
          console.error("[dictation] the key listener didn't start:", error.message);
          once();
        });
      },
      stop: () => {
        child.stdin.end();
        child.kill();
      },
    };
  };
}
