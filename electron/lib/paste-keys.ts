import path from "node:path";

/** A program that presses the system's paste keys in whichever app is in front. */
export interface Keystroke {
  command: string;
  args: string[];
}

/** How a paste reaches the app in front, or what it is missing. */
export type PasteRoute =
  | { kind: "keys"; keystroke: Keystroke }
  /** macOS: Nota isn't allowed under Privacy & Security → Accessibility. */
  | { kind: "needsPermission" }
  /** Linux: none of xdotool, wtype or ydotool is installed for this session. */
  | { kind: "needsTool" }
  /** NOTA_PASTE=off (e2e tests): leave the text on the clipboard. */
  | { kind: "off" };

export interface PasteEnvironment {
  platform: NodeJS.Platform;
  env: Readonly<Record<string, string | undefined>>;
  /** macOS: whether Nota may post key events (Accessibility). */
  trusted: () => boolean;
  /** Whether a program is on the PATH. */
  hasCommand: (name: string) => boolean;
}

/** kVK_ANSI_V: the V key's position, which ⌘ shortcuts use under any layout (Ethiopic included). */
const MAC_V_KEY = 9;

/**
 * JavaScript for Automation that posts ⌘V straight to the window server
 * (CGEventPost), so only Accessibility is needed, not control of System
 * Events. A private event source keeps keys still held (the shortcut's ⇧)
 * out of the paste.
 */
export const MAC_PASTE_SCRIPT = [
  'ObjC.import("CoreGraphics");',
  "const source = $.CGEventSourceCreate($.kCGEventSourceStatePrivate);",
  "for (const down of [true, false]) {",
  `  const event = $.CGEventCreateKeyboardEvent(source, ${MAC_V_KEY}, down);`,
  "  $.CGEventSetFlags(event, $.kCGEventFlagMaskCommand);",
  "  $.CGEventPost($.kCGHIDEventTap, event);",
  "}",
].join("\n");

/** SendKeys sends through SendInput; System.Windows.Forms ships with every Windows. */
export const WINDOWS_PASTE_SCRIPT =
  "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')";

const LINUX_EVDEV_CTRL = 29;
const LINUX_EVDEV_V = 47;

/** Wayland tools first: xdotool there reaches only X11 (XWayland) windows. */
const WAYLAND_TOOLS: readonly Keystroke[] = [
  { command: "wtype", args: ["-M", "ctrl", "v", "-m", "ctrl"] },
  {
    command: "ydotool",
    args: ["key", `${LINUX_EVDEV_CTRL}:1`, `${LINUX_EVDEV_V}:1`, `${LINUX_EVDEV_V}:0`, `${LINUX_EVDEV_CTRL}:0`],
  },
];
const X11_TOOLS: readonly Keystroke[] = [{ command: "xdotool", args: ["key", "--clearmodifiers", "ctrl+v"] }];

function isWayland(env: PasteEnvironment["env"]): boolean {
  return env.XDG_SESSION_TYPE === "wayland" || (!!env.WAYLAND_DISPLAY && !env.DISPLAY);
}

function linuxRoute({ env, hasCommand }: PasteEnvironment): PasteRoute {
  const tools = isWayland(env) ? WAYLAND_TOOLS : X11_TOOLS;
  const keystroke = tools.find((tool) => hasCommand(tool.command));
  return keystroke ? { kind: "keys", keystroke } : { kind: "needsTool" };
}

/** Picks how to press paste on this system; asked again before every paste, since permissions change. */
export function pasteRoute(environment: PasteEnvironment): PasteRoute {
  if (environment.env.NOTA_PASTE === "off") return { kind: "off" };
  switch (environment.platform) {
    case "darwin":
      return environment.trusted()
        ? { kind: "keys", keystroke: { command: "osascript", args: ["-l", "JavaScript", "-e", MAC_PASTE_SCRIPT] } }
        : { kind: "needsPermission" };
    case "win32":
      return {
        kind: "keys",
        keystroke: {
          command: "powershell.exe",
          args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WINDOWS_PASTE_SCRIPT],
        },
      };
    default:
      return linuxRoute(environment);
  }
}

/** Whether `name` is an executable in one of PATH's folders. */
export function commandOnPath(
  name: string,
  searchPath: string | undefined,
  isExecutable: (file: string) => boolean,
): boolean {
  return (searchPath ?? "")
    .split(path.delimiter)
    .filter(Boolean)
    .some((folder) => isExecutable(path.join(folder, name)));
}
