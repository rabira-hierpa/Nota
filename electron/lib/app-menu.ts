import { app, Menu } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import { KEYMAP } from "@shared/keymap";
import type { CommandId, KeyBinding, KeyGroup } from "@shared/keymap";
import { commandLabel, MENU_LABELS } from "@shared/keymap-labels";
import type { Locale } from "@shared/types/locale";

/** Settings sits in the app menu on a Mac (in File elsewhere), not in View with the rest of its group. */
const SETTINGS: CommandId = "openSettings";

interface MenuOptions {
  development: boolean;
  /** The interface's language, chosen in Settings. */
  locale: Locale;
  /** The shortcut for dictating into any app, or null while that is turned off. */
  dictationAccelerator: string | null;
}

type MenuContext = Pick<MenuOptions, "locale" | "dictationAccelerator">;

function menuItem(binding: KeyBinding, send: (command: CommandId) => void, context: MenuContext): MenuItemConstructorOptions {
  const item = { label: commandLabel(binding, context.locale), click: () => send(binding.command) };
  if (!binding.global) return { ...item, accelerator: binding.accelerator };
  // A global shortcut is the system's (globalShortcut): the menu only shows it.
  const accelerator = context.dictationAccelerator;
  return accelerator ? { ...item, accelerator, registerAccelerator: false } : { ...item, visible: false };
}

function commandItems(groups: KeyGroup[], send: (command: CommandId) => void, context: MenuContext): MenuItemConstructorOptions[] {
  return KEYMAP.filter((binding) => binding.inMenu && groups.includes(binding.group) && binding.command !== SETTINGS).map(
    (binding) => menuItem(binding, send, context),
  );
}

/**
 * The app's menu bar, built from the shared KEYMAP so the menu, the
 * renderer's shortcuts panel and the keys themselves never disagree. Choosing
 * an item sends its command to the renderer. Standard Edit items keep text
 * editing (copy, paste, undo) working. About and Help send commands of their
 * own (MENU_COMMANDS), which have no keys. Rebuilt when the language changes.
 */
export function buildAppMenu(send: (command: CommandId) => void, { development, ...context }: MenuOptions): Menu {
  const isMac = process.platform === "darwin";
  const words = MENU_LABELS[context.locale];
  const settings = KEYMAP.filter((binding) => binding.command === SETTINGS).map((binding) => menuItem(binding, send, context));

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { label: words.about, click: () => send("showAbout") },
              { type: "separator" as const },
              ...settings,
              { type: "separator" as const },
              { role: "hide" as const, label: words.hide },
              { role: "hideOthers" as const, label: words.hideOthers },
              { role: "unhide" as const, label: words.unhide },
              { type: "separator" as const },
              { role: "quit" as const, label: words.quit },
            ],
          },
        ]
      : []),
    {
      label: words.file,
      submenu: [
        ...commandItems(["Notes"], send, context),
        { type: "separator" },
        ...commandItems(["Voice"], send, context),
        ...(isMac ? [] : [{ type: "separator" as const }, ...settings, { role: "quit" as const, label: words.quit }]),
      ],
    },
    {
      label: words.edit,
      submenu: [
        { role: "undo", label: words.undo },
        { role: "redo", label: words.redo },
        { type: "separator" },
        { role: "cut", label: words.cut },
        { role: "copy", label: words.copy },
        { role: "paste", label: words.paste },
        { role: "pasteAndMatchStyle", label: words.pasteAndMatchStyle },
        { role: "selectAll", label: words.selectAll },
      ],
    },
    { label: words.note, submenu: commandItems(["Note"], send, context) },
    {
      label: words.view,
      submenu: [
        ...commandItems(["View"], send, context),
        { type: "separator" },
        { role: "togglefullscreen", label: words.toggleFullScreen },
        ...(development
          ? [
              { type: "separator" as const },
              { role: "reload" as const, label: words.reload },
              { role: "toggleDevTools" as const, label: words.toggleDevTools },
            ]
          : []),
      ],
    },
    { role: "windowMenu", label: words.window },
    {
      role: "help",
      label: words.help,
      submenu: [
        { label: words.reportProblem, click: () => send("reportProblem") },
        { label: words.suggestIdea, click: () => send("suggestIdea") },
        { type: "separator" },
        { label: words.website, click: () => send("openWebsite") },
        ...(isMac ? [] : [{ type: "separator" as const }, { label: words.about, click: () => send("showAbout") }]),
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}
