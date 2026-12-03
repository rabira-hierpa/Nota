import type {
  Engines,
  SystemDictationControls,
} from "@main/ipc/desktop-handlers";
import {
  createDesktopHandlers,
  HANDLER_ERRORS,
} from "@main/ipc/desktop-handlers";
import { ModelSetup } from "@main/lib/model-setup";
import { NoteVault } from "@main/lib/note-vault";
import { NotesRepo } from "@main/lib/notes-repo";
import { Onboarding } from "@main/lib/onboarding";
import type { TranscriptionEngine } from "@main/lib/transcription-engine";
import { DICTATION_ERRORS } from "@shared/messages";
import { DEFAULT_SYSTEM_DICTATION } from "@shared/schemas/system-dictation";
import type { LinkId, OpenLinkInput } from "@shared/types/about";
import type { ModelId } from "@shared/types/engine";
import type { Locale } from "@shared/types/locale";
import type {
  CreateNoteInput,
  CreateVoiceNoteInput,
  ExportNoteInput,
} from "@shared/types/note";
import type { Result } from "@shared/types/result";
import type {
  HoldKey,
  SystemDictationSettings,
} from "@shared/types/system-dictation";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let dir: string;
let repo: NotesRepo;
let vault: NoteVault;
let exported: ExportNoteInput[];
let engineResult: Result<string>;
let pickedFile: string | null;
let locales: Locale[];

function fakeEngine() {
  return {
    status: (): ReturnType<TranscriptionEngine["status"]> =>
      Promise.resolve({ kind: "online" }),
    transcribe: vi.fn(() => Promise.resolve(engineResult)),
    release: vi.fn<() => void>(),
    prepare: vi.fn<() => void>(),
  } satisfies TranscriptionEngine;
}

let hohe: ReturnType<typeof fakeEngine>;
let buzzasr: ReturnType<typeof fakeEngine>;
let engines: Engines;

const voice: CreateVoiceNoteInput = {
  audio: new Uint8Array(100),
  durationMs: 2000,
};
const missingId = "4f0e3b4a-5f53-4a8e-9f51-0d7a1b8f6c2e";

/** Dictation into other apps, recording what the handlers ask of it. The flow itself is tested on its own. */
function fakeDictation() {
  const record = {
    taken: new Set<string>(),
    abandoned: [] as boolean[],
    paused: [] as boolean[],
    cancelled: 0,
  };
  let settings: SystemDictationSettings = DEFAULT_SYSTEM_DICTATION;
  const controls: SystemDictationControls = {
    settings: () => settings,
    updateSettings: async (next) => {
      if (record.taken.has(next.accelerator)) return false;
      settings = next;
      return true;
    },
    pasteAccess: () => "needsPermission",
    holdAccess: () => "needsPermission",
    fnKeyTaken: async () => true,
    requestPastePermission: vi.fn(async () => undefined),
    openKeyboardSettings: vi.fn(async () => undefined),
    pauseShortcut: (paused) => void record.paused.push(paused),
    submit: vi.fn<SystemDictationControls["submit"]>(
      async (_dictation, transcribe) => {
        const result = await transcribe();
        return result.success
          ? { success: true, data: { kind: "pasted" } }
          : result;
      },
    ),
    abandon: (showing) => void record.abandoned.push(showing),
    cancel: () => {
      record.cancelled += 1;
    },
  };
  return { record, controls };
}

let dictation: ReturnType<typeof fakeDictation>;
let opened: string[];
let licencesOpened: number;

function handlers() {
  return createDesktopHandlers({
    repo,
    engines,
    vault,
    saveExport: async (input) => {
      exported.push(input);
      return true;
    },
    pickAudioFile: async () => pickedFile,
    onLocale: (locale) => locales.push(locale),
    // A setup script that does nothing; the runner itself is tested on its own.
    setup: new ModelSetup(dir, dir, () => undefined),
    onboarding: new Onboarding(
      path.join(dir, "onboarded"),
      async () => (await repo.list()).length > 0,
      false,
    ),
    systemDictation: dictation.controls,
    about: {
      info: { version: "1.0.0", system: "macOS 15.3.1 (arm64)" },
      openUrl: async (url) => void opened.push(url),
      feedbackUrl: ({ kind, model }) => `feedback:${kind}:${model ?? "none"}`,
      openLicences: async () => {
        licencesOpened += 1;
      },
      checkForUpdates: async () => ({ success: true, data: { kind: "latest" } }),
    },
  });
}

async function voiceNote() {
  const result = await handlers().createVoiceNote(voice);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

beforeEach(async () => {
  opened = [];
  licencesOpened = 0;
  dir = await mkdtemp(path.join(tmpdir(), "nota-ipc-"));
  vault = new NoteVault(path.join(dir, "vault.json"));
  repo = new NotesRepo(path.join(dir, "notes"), { vault });
  exported = [];
  hohe = fakeEngine();
  buzzasr = fakeEngine();
  engines = new Map<ModelId, TranscriptionEngine>([
    ["hohe", hohe],
    ["buzzasr", buzzasr],
  ]);
  engineResult = { success: true, data: "ሰላም ዓለም" };
  pickedFile = null;
  locales = [];
  dictation = fakeDictation();
});

afterEach(() => rm(dir, { recursive: true, force: true }));

describe("createDesktopHandlers", () => {
  it("rejects payloads that do not match the contract", async () => {
    const api = handlers();
    const tooShort = { audio: new Uint8Array(10), durationMs: 2000 };
    const extraField = {
      content: "",
      text: "",
      path: "/etc/passwd",
    } as CreateNoteInput;
    const longClip = {
      audio: new Uint8Array(3 * 1024 * 1024),
      model: "hohe" as const,
    };
    const unknownModel = { id: missingId, model: "gpt" as ModelId };
    const hugeNote = { content: "x".repeat(1_000_001), text: "" };

    expect(await api.createVoiceNote(tooShort)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await api.createNote(extraField)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await api.createNote(hugeNote)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await api.readAudio("../../etc/passwd")).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await api.deleteNote("../x")).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await api.transcribeClip(longClip)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await api.transcribe(unknownModel)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(hohe.transcribe).not.toHaveBeenCalled();
  });

  it("writes the chosen model's transcript into the note and records which model wrote it", async () => {
    const { id } = await voiceNote();
    const result = await handlers().transcribe({ id, model: "buzzasr" });

    expect(result).toMatchObject({
      success: true,
      data: {
        text: "ሰላም ዓለም",
        content: "<p>ሰላም ዓለም</p>",
        audio: { transcription: { status: "done", model: "buzzasr" } },
      },
    });
    // A whole recording gets its sentence ends back, where the engine can add them.
    expect(buzzasr.transcribe).toHaveBeenCalledExactlyOnceWith(
      expect.any(Uint8Array),
      `${id}.wav`,
      { punctuate: true },
    );
    expect(hohe.transcribe).not.toHaveBeenCalled();
  });

  it("records an engine failure on the note instead of failing the call", async () => {
    const { id } = await voiceNote();
    engineResult = {
      success: false,
      error: "Hohe stopped unexpectedly. Try again.",
    };

    expect(await handlers().transcribe({ id, model: "hohe" })).toMatchObject({
      success: true,
      data: {
        audio: {
          transcription: {
            status: "error",
            message: "Hohe stopped unexpectedly. Try again.",
          },
        },
      },
    });
  });

  it("frees the other models' memory when one is used", async () => {
    await handlers().prepareModel("hohe");

    expect(hohe.prepare).toHaveBeenCalledOnce();
    expect(buzzasr.release).toHaveBeenCalledOnce();
    expect(hohe.release).not.toHaveBeenCalled();
  });

  it("refuses a model that isn't on offer", async () => {
    const { id } = await voiceNote();

    expect(await handlers().transcribe({ id, model: "voicestudio" })).toEqual({
      success: false,
      error: HANDLER_ERRORS.noModel,
    });
    expect(await handlers().prepareModel("voicestudio")).toEqual({
      success: false,
      error: HANDLER_ERRORS.noModel,
    });
  });

  it("transcribes a dictation clip without storing anything", async () => {
    const api = handlers();

    expect(
      await api.transcribeClip({ audio: new Uint8Array(100), model: "hohe" }),
    ).toEqual({
      success: true,
      data: "ሰላም ዓለም",
    });
    expect(hohe.transcribe.mock.calls[0]).toHaveLength(2);
    expect(await api.listNotes()).toEqual({ success: true, data: [] });
  });

  it("only deletes for good from the Trash", async () => {
    const api = handlers();
    const { id } = await voiceNote();

    expect(await api.deleteNote(id)).toEqual({
      success: false,
      error: HANDLER_ERRORS.state,
    });
    await api.setTrashed({ id, trashed: true });
    expect(await api.deleteNote(id)).toEqual({ success: true, data: { id } });
    expect(await api.transcribe({ id, model: "hohe" })).toEqual({
      success: false,
      error: HANDLER_ERRORS.notFound,
    });
  });

  it("lists every model with its status, in order, and whether it is built in", async () => {
    buzzasr.status = () =>
      Promise.resolve({ kind: "offline", reason: "BuzzASR isn't set up yet." });
    engines = new Map<ModelId, TranscriptionEngine>([
      ["hohe", { ...hohe, builtIn: true }],
      ["buzzasr", buzzasr],
    ]);

    expect(await handlers().listModels()).toEqual({
      success: true,
      data: [
        { model: "hohe", builtIn: true, kind: "online" },
        {
          model: "buzzasr",
          builtIn: false,
          kind: "offline",
          reason: "BuzzASR isn't set up yet.",
        },
      ],
    });
  });

  // Three scrypts; under a full suite each can take seconds when workers contend.
  it(
    "locks a note behind the password, and says so plainly when it's needed",
    { timeout: 15_000 },
    async () => {
      const api = handlers();
      const created = await api.createNote({
        content: "<p>ሚስጥር</p>",
        text: "ሚስጥር",
      });
      if (!created.success) throw new Error(created.error);
      const { id } = created.data;

      expect(await api.setLocked({ id, locked: true })).toEqual({
        success: false,
        error: HANDLER_ERRORS.locked,
      });
      expect(await api.setLockPassword("123")).toEqual({
        success: false,
        error: HANDLER_ERRORS.invalid,
      });
      expect(await api.setLockPassword("ጠንካራ-ቃል")).toEqual({
        success: true,
        data: { hasPassword: true, unlocked: true },
      });
      expect(await api.setLocked({ id, locked: true })).toMatchObject({
        success: true,
        data: { text: "ሚስጥር" },
      });

      await api.lockNotes();
      expect(await api.openLockedNote(id)).toEqual({
        success: false,
        error: HANDLER_ERRORS.locked,
      });
      expect(await api.unlockNotes("wrong-guess")).toEqual({
        success: false,
        error: HANDLER_ERRORS.wrongPassword,
      });
      expect(await api.unlockNotes("ጠንካራ-ቃል")).toMatchObject({
        success: true,
        data: { unlocked: true },
      });
      expect(await api.openLockedNote(id)).toMatchObject({
        success: true,
        data: { content: "<p>ሚስጥር</p>" },
      });
    },
  );

  it("hands a valid export to the save step", async () => {
    const api = handlers();

    expect(
      await api.exportNote({ title: "ሰላም", format: "md", data: "# ሰላም" }),
    ).toEqual({ success: true, data: { saved: true } });
    expect(
      await api.exportNote({ title: "x", format: "exe" as "md", data: "" }),
    ).toEqual({ success: false, error: HANDLER_ERRORS.invalid });
    expect(exported).toEqual([{ title: "ሰላም", format: "md", data: "# ሰላም" }]);
  });

  it("starts a known model's setup only, one at a time", async () => {
    const api = handlers();

    expect(await api.startModelSetup("gpt" as "hohe")).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await api.startModelSetup("voicestudio" as "hohe")).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
  });

  it("shows the setup guide on a fresh install until it is completed", async () => {
    const api = handlers();

    expect(await api.getOnboarding()).toEqual({
      success: true,
      data: { show: true },
    });
    await api.completeOnboarding();
    expect(await api.getOnboarding()).toEqual({
      success: true,
      data: { show: false },
    });
  });
});

describe("openAudioFile", () => {
  it("returns nothing when the dialog is cancelled", async () => {
    expect(await handlers().openAudioFile()).toEqual({
      success: true,
      data: null,
    });
  });

  it("returns the picked file's name and bytes, for the renderer to decode", async () => {
    pickedFile = path.join(dir, "ቃለ መጠይቅ.m4a");
    await writeFile(pickedFile, new Uint8Array([1, 2, 3]));
    const result = await handlers().openAudioFile();
    expect(result).toEqual({
      success: true,
      data: { name: "ቃለ መጠይቅ.m4a", data: new Uint8Array([1, 2, 3]) },
    });
  });

  it("says so when the file can't be read, without naming its path", async () => {
    pickedFile = path.join(dir, "gone.mp3");
    const result = await handlers().openAudioFile();
    expect(result).toEqual({ success: false, error: HANDLER_ERRORS.generic });
  });
});

describe("setLocale", () => {
  it("passes a known language on, for the menu bar", async () => {
    expect(await handlers().setLocale({ locale: "am" })).toEqual({
      success: true,
      data: null,
    });
    expect(locales).toEqual(["am"]);
  });

  it("refuses anything else", async () => {
    // @ts-expect-error: what another process might send.
    expect(await handlers().setLocale({ locale: "fr" })).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(locales).toEqual([]);
  });
});

describe("dictation into other apps", () => {
  const wav = new Uint8Array(32_044);

  const blocked = {
    paste: "needsPermission",
    hold: "needsPermission",
    fnKeyTaken: true,
  } as const;

  it("reports the settings, whether pasting and holding a key work, and whether macOS uses fn too", async () => {
    expect(await handlers().getSystemDictation()).toEqual({
      success: true,
      data: { settings: DEFAULT_SYSTEM_DICTATION, ...blocked },
    });
  });

  it("saves new settings, and says so when another app holds the shortcut", async () => {
    const next = {
      enabled: true,
      holdKey: "RightOption",
      accelerator: "Ctrl+Alt+D",
      keepAsNotes: true,
    } as const;
    expect(await handlers().setSystemDictation(next)).toEqual({
      success: true,
      data: { settings: next, ...blocked },
    });
    dictation.record.taken.add("Alt+F2");
    expect(
      await handlers().setSystemDictation({ ...next, accelerator: "Alt+F2" }),
    ).toEqual({
      success: false,
      error: DICTATION_ERRORS.shortcutTaken,
    });
  });

  it("refuses a shortcut that would take ordinary typing away from every app", async () => {
    const result = await handlers().setSystemDictation({
      enabled: true,
      holdKey: null,
      accelerator: "Shift+A",
      keepAsNotes: false,
    });
    expect(result).toEqual({ success: false, error: HANDLER_ERRORS.invalid });
  });

  it("refuses a key to hold that isn't on the list", async () => {
    const input = { ...DEFAULT_SYSTEM_DICTATION, holdKey: "A" as HoldKey };
    expect(await handlers().setSystemDictation(input)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
  });

  it("transcribes the pill's recording whole, with sentence ends, in the chosen model", async () => {
    const result = await handlers().submitDictation({
      audio: wav,
      model: "buzzasr",
    });
    expect(result).toEqual({ success: true, data: { kind: "pasted" } });
    expect(buzzasr.transcribe).toHaveBeenCalledWith(
      wav,
      "system-dictation.wav",
      { punctuate: true },
    );
    expect(hohe.release).toHaveBeenCalled();
  });

  it("lets the pill show why when the recording or the model is no good", async () => {
    engines = new Map([["hohe", hohe]]);
    expect(
      await handlers().submitDictation({ audio: wav, model: "buzzasr" }),
    ).toEqual({
      success: false,
      error: HANDLER_ERRORS.noModel,
    });
    expect(
      await handlers().submitDictation({
        audio: new Uint8Array(10),
        model: "hohe",
      }),
    ).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(dictation.record.abandoned).toEqual([true, true]);
    expect(dictation.controls.submit).not.toHaveBeenCalled();
  });

  it("passes the pill's cancel, its abandon and the shortcut pause on", async () => {
    await handlers().cancelDictation();
    await handlers().abandonDictation({ showing: false });
    await handlers().pauseDictationShortcut({ paused: true });
    await handlers().requestPastePermission();
    await handlers().openKeyboardSettings();
    expect(dictation.record.cancelled).toBe(1);
    expect(dictation.record.abandoned).toEqual([false]);
    expect(dictation.record.paused).toEqual([true]);
    expect(dictation.controls.requestPastePermission).toHaveBeenCalled();
    expect(dictation.controls.openKeyboardSettings).toHaveBeenCalled();
  });
});

describe("about", () => {
  it("tells the version and the system", async () => {
    expect(await handlers().getAppInfo()).toEqual({
      success: true,
      data: { version: "1.0.0", system: "macOS 15.3.1 (arm64)" },
    });
  });

  it("opens only the known pages, by name, never an address from the renderer", async () => {
    expect(await handlers().openLink({ link: "hohe" })).toEqual({
      success: true,
      data: null,
    });
    const address = { link: "https://evil.example" as LinkId };
    const extraField = {
      link: "website",
      url: "https://evil.example",
    } as OpenLinkInput;
    expect(await handlers().openLink(address)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(await handlers().openLink(extraField)).toEqual({
      success: false,
      error: HANDLER_ERRORS.invalid,
    });
    expect(opened).toEqual(["https://huggingface.co/snapwre/hohe-asr-amharic"]);
  });

  it("opens a new issue for feedback, and the models' notice", async () => {
    await handlers().openFeedback({ kind: "problem", model: "hohe" });
    await handlers().openFeedback({ kind: "idea" });
    await handlers().openLicences();
    expect(opened).toEqual(["feedback:problem:hohe", "feedback:idea:none"]);
    expect(licencesOpened).toBe(1);
  });

  it("passes on a check for updates result", async () => {
    expect(await handlers().checkForUpdates()).toEqual({
      success: true,
      data: { kind: "latest" },
    });
  });

  it("opens the download page by name", async () => {
    expect(await handlers().openLink({ link: "download" })).toEqual({
      success: true,
      data: null,
    });
    expect(opened).toEqual(["https://nota.et/#download"]);
  });
});
