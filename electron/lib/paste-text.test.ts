import { beforeEach, describe, expect, it } from "vitest";
import type { PasteRoute } from "@main/lib/paste-keys";
import { pasteText, RESTORE_CLIPBOARD_AFTER_MS } from "@main/lib/paste-text";
import type { ClipboardAccess, PasteDeps } from "@main/lib/paste-text";

/** A clipboard that holds one "rich" entry: its text and what else came with it. */
interface Entry {
  text: string;
  extra: string;
}

let board: Entry;
let pressed: string[];
let pressWorks: boolean;
let scheduled: { task: () => Promise<void>; ms: number }[];

const clipboard: ClipboardAccess<Entry> = {
  save: async () => ({ ...board }),
  restore: async (saved) => {
    board = saved;
  },
  writeText: async (text) => {
    board = { text, extra: "" };
  },
  readText: async () => board.text,
};

const keys: PasteRoute = { kind: "keys", keystroke: { command: "osascript", args: [] } };

function deps(route: PasteRoute = keys): PasteDeps<Entry> {
  return {
    clipboard,
    route: () => route,
    press: async ({ command }) => {
      pressed.push(command);
      return pressWorks;
    },
    later: (task, ms) => void scheduled.push({ task, ms }),
  };
}

async function runLater(): Promise<void> {
  for (const { task } of scheduled.splice(0)) await task();
}

beforeEach(() => {
  board = { text: "what the user copied", extra: "<b>rich</b>" };
  pressed = [];
  pressWorks = true;
  scheduled = [];
});

describe("pasteText", () => {
  it("pastes through the clipboard, then puts the user's clipboard back", async () => {
    expect(await pasteText("ሰላም ዓለም።", deps())).toEqual({ kind: "pasted" });
    expect(pressed).toEqual(["osascript"]);
    expect(board.text).toBe("ሰላም ዓለም።");
    expect(scheduled.map(({ ms }) => ms)).toEqual([RESTORE_CLIPBOARD_AFTER_MS]);
    await runLater();
    expect(board).toEqual({ text: "what the user copied", extra: "<b>rich</b>" });
  });

  it("leaves something copied in the meantime alone", async () => {
    await pasteText("ሰላም", deps());
    board = { text: "copied just now", extra: "" };
    await runLater();
    expect(board.text).toBe("copied just now");
  });

  it("leaves the text on the clipboard when pasting needs a permission or a tool", async () => {
    expect(await pasteText("ሰላም", deps({ kind: "needsPermission" }))).toEqual({ kind: "copied", reason: "permission" });
    expect(await pasteText("ሰላም", deps({ kind: "needsTool" }))).toEqual({ kind: "copied", reason: "noTool" });
    expect(await pasteText("ሰላም", deps({ kind: "off" }))).toEqual({ kind: "copied", reason: "off" });
    expect(pressed).toEqual([]);
    expect(scheduled).toEqual([]);
    expect(board.text).toBe("ሰላም");
  });

  it("leaves the text on the clipboard when pressing paste fails", async () => {
    pressWorks = false;
    expect(await pasteText("ሰላም", deps())).toEqual({ kind: "copied", reason: "failed" });
    expect(scheduled).toEqual([]);
    expect(board.text).toBe("ሰላም");
  });
});
