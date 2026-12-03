import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { NoteNotFoundError, NoteStateError } from "@main/lib/notes-repo";
import type { NotesRepo } from "@main/lib/notes-repo";
import { PasswordExistsError, VaultLockedError, WrongPasswordError } from "@main/lib/note-vault";
import type { NoteVault } from "@main/lib/note-vault";
import type { ModelSetup } from "@main/lib/model-setup";
import type { Onboarding } from "@main/lib/onboarding";
import type { Dictation } from "@main/lib/system-dictation";
import type { TranscriptionEngine } from "@main/lib/transcription-engine";
import { LINK_URLS } from "@shared/links";
import { DICTATION_ERRORS, HANDLER_ERRORS } from "@shared/messages";
import { openFeedbackInputSchema, openLinkInputSchema } from "@shared/schemas/about";
import { localModelIdSchema, modelIdSchema } from "@shared/schemas/engine";
import { setLocaleInputSchema } from "@shared/schemas/locale";
import {
  abandonDictationInputSchema,
  pauseDictationShortcutInputSchema,
  submitDictationInputSchema,
  systemDictationSettingsSchema,
} from "@shared/schemas/system-dictation";
import {
  attachAudioInputSchema,
  createNoteInputSchema,
  createVoiceNoteInputSchema,
  exportNoteInputSchema,
  MAX_IMPORT_BYTES,
  noteIdSchema,
  passwordSchema,
  setArchivedInputSchema,
  setFavoriteInputSchema,
  setLockedInputSchema,
  setPinnedInputSchema,
  setTrashedInputSchema,
  transcribeClipInputSchema,
  transcribeInputSchema,
  updateNoteContentInputSchema,
} from "@shared/schemas/note";
import type { AppInfo, OpenFeedbackInput, UpdateCheck } from "@shared/types/about";
import type { DesktopApi } from "@shared/types/desktop-api";
import type { ModelId } from "@shared/types/engine";
import type { Locale } from "@shared/types/locale";
import type { ExportNoteInput, Note, TranscribeInput } from "@shared/types/note";
import type { Result } from "@shared/types/result";
import type {
  DictationOutcome,
  HoldAccess,
  PasteAccess,
  SystemDictationSettings,
  SystemDictationStatus,
} from "@shared/types/system-dictation";
import type { z } from "zod";

export { HANDLER_ERRORS };

/** Every model on offer, in the order the renderer lists them. */
export type Engines = ReadonlyMap<ModelId, TranscriptionEngine>;

/** Saves an export where the user picks (a save dialog); false if they cancel. */
export type SaveExport = (input: ExportNoteInput) => Promise<boolean>;

/** Asks for a recording to transcribe (an open dialog): its path, or null if they cancel. */
export type PickAudioFile = () => Promise<string | null>;

class ImportTooLargeError extends Error {}
class ShortcutTakenError extends Error {}

/** Dictation into other apps, as the handlers drive it (main.ts puts it together). */
export interface SystemDictationControls {
  settings(): SystemDictationSettings;
  /** False when another app holds the new shortcut; nothing changes then. */
  updateSettings(settings: SystemDictationSettings): Promise<boolean>;
  pasteAccess(): PasteAccess;
  holdAccess(): HoldAccess;
  /** macOS: whether the 🌐 fn key also does something of the system's (emoji, input source). */
  fnKeyTaken(): Promise<boolean>;
  requestPastePermission(): Promise<void>;
  openKeyboardSettings(): Promise<void>;
  pauseShortcut(paused: boolean): void;
  submit(dictation: Omit<Dictation, "text">, transcribe: () => Promise<Result<string>>): Promise<Result<DictationOutcome>>;
  abandon(showing: boolean): void;
  cancel(): void;
}

export interface HandlerDeps {
  repo: NotesRepo;
  engines: Engines;
  vault: NoteVault;
  saveExport: SaveExport;
  pickAudioFile: PickAudioFile;
  setup: ModelSetup;
  onboarding: Onboarding;
  /** The interface's language changed: rebuild what main draws (the menu bar) in it. */
  onLocale: (locale: Locale) => void;
  systemDictation: SystemDictationControls;
  about: AboutControls;
}

/** What the About dialog and the feedback links need from main. */
export interface AboutControls {
  info: AppInfo;
  /** Opens an address in the browser. Only addresses main built are passed. */
  openUrl(url: string): Promise<void>;
  /** Builds the address of a new GitHub issue (`feedbackUrl`). */
  feedbackUrl(input: OpenFeedbackInput): string;
  /** Opens the speech models' notice in the system's text viewer. */
  openLicences(): Promise<void>;
  /** Asks GitHub for the latest release. Already returns a Result. */
  checkForUpdates(): Promise<Result<UpdateCheck>>;
}

const MAX_STORED_ERROR_LENGTH = 500;
const CLIP_FILE_NAME = "dictation.wav";
const SYSTEM_DICTATION_FILE_NAME = "system-dictation.wav";

/**
 * The main-process side of `window.desktop`. Arguments are typed by the
 * contract but arrive from another process, so every one is parsed again.
 */
export function createDesktopHandlers({
  repo,
  engines,
  vault,
  saveExport,
  pickAudioFile,
  setup,
  onboarding,
  onLocale,
  systemDictation,
  about,
}: HandlerDeps): DesktopApi {
  /** The engine about to run; the others let go of their memory while idle. */
  function engineFor(model: ModelId): TranscriptionEngine | null {
    const engine = engines.get(model);
    if (!engine) return null;
    for (const [other, idle] of engines) {
      if (other !== model) idle.release?.();
    }
    return engine;
  }

  async function transcribe(engine: TranscriptionEngine, { id, model }: TranscribeInput): Promise<Note> {
    const audio = await repo.readAudio(id);
    const result = await engine.transcribe(audio, `${id}.wav`, { punctuate: true });
    // An engine failure is part of the note's state, not an IPC failure: the
    // renderer shows the message on the note.
    return result.success
      ? repo.setTranscription(id, { status: "done", transcribedAt: new Date().toISOString(), model }, result.data)
      : repo.setTranscription(id, { status: "error", message: result.error.slice(0, MAX_STORED_ERROR_LENGTH) });
  }

  async function dictationStatus(): Promise<SystemDictationStatus> {
    return {
      settings: systemDictation.settings(),
      paste: systemDictation.pasteAccess(),
      hold: systemDictation.holdAccess(),
      fnKeyTaken: await systemDictation.fnKeyTaken(),
    };
  }

  /** The pill's recording, transcribed whole so it gets sentence ends, like a recording. */
  function submitDictation(input: z.input<typeof submitDictationInputSchema>): Promise<Result<DictationOutcome>> {
    const parsed = submitDictationInputSchema.safeParse(input);
    const engine = parsed.success ? engineFor(parsed.data.model) : null;
    if (!parsed.success || !engine) {
      // The pill shows why; keep it up while it does.
      systemDictation.abandon(true);
      return parsed.success ? unavailable() : invalid();
    }
    const { audio, model } = parsed.data;
    return systemDictation.submit({ audio, model }, () =>
      engine.transcribe(audio, SYSTEM_DICTATION_FILE_NAME, { punctuate: true }),
    );
  }

  return {
    listNotes: () => attempt(() => repo.list()),
    createNote: (input) => withValid(createNoteInputSchema, input, (valid) => repo.create(valid)),
    createVoiceNote: (input) => withValid(createVoiceNoteInputSchema, input, (valid) => repo.createVoice(valid)),
    updateNoteContent: (input) =>
      withValid(updateNoteContentInputSchema, input, ({ id, content, text }) => repo.updateContent(id, { content, text })),
    setFavorite: (input) =>
      withValid(setFavoriteInputSchema, input, ({ id, favorite }) => repo.setFavorite(id, favorite)),
    setTrashed: (input) => withValid(setTrashedInputSchema, input, ({ id, trashed }) => repo.setTrashed(id, trashed)),
    deleteNote: (id) =>
      withValid(noteIdSchema, id, async (valid) => {
        await repo.remove(valid);
        return { id: valid };
      }),
    emptyTrash: () => attempt(async () => ({ ids: await repo.emptyTrash() })),
    setPinned: (input) => withValid(setPinnedInputSchema, input, ({ id, pinned }) => repo.setPinned(id, pinned)),
    setArchived: (input) =>
      withValid(setArchivedInputSchema, input, ({ id, archived }) => repo.setArchived(id, archived)),
    setLocked: (input) => withValid(setLockedInputSchema, input, ({ id, locked }) => repo.setLocked(id, locked)),
    openLockedNote: (id) => withValid(noteIdSchema, id, (valid) => repo.openLocked(valid)),
    getLockStatus: () => attempt(() => vault.status()),
    setLockPassword: (password) => withValid(passwordSchema, password, (valid) => vault.setPassword(valid)),
    unlockNotes: (password) => withValid(passwordSchema, password, (valid) => vault.unlock(valid)),
    lockNotes: () =>
      attempt(async () => {
        // Let saves already sent (an editor closing as the notes lock) seal first.
        await repo.flush();
        vault.lock();
        return vault.status();
      }),
    exportNote: (input) => withValid(exportNoteInputSchema, input, async (valid) => ({ saved: await saveExport(valid) })),
    attachAudio: (input) =>
      withValid(attachAudioInputSchema, input, ({ id, audio, durationMs, transcribedBy }) =>
        repo.attachAudio(id, { audio, durationMs }, transcribedBy),
      ),
    setLocale: (input) =>
      withValid(setLocaleInputSchema, input, async ({ locale }) => {
        onLocale(locale);
        return null;
      }),
    readAudio: (id) => withValid(noteIdSchema, id, (valid) => repo.readAudio(valid)),
    // The renderer decodes it (Chromium reads m4a, mp3, ogg…) and saves it as a voice note.
    openAudioFile: () =>
      attempt(async () => {
        const filePath = await pickAudioFile();
        if (!filePath) return null;
        if ((await stat(filePath)).size > MAX_IMPORT_BYTES) throw new ImportTooLargeError();
        return { name: path.basename(filePath), data: new Uint8Array(await readFile(filePath)) };
      }),
    transcribe: (input) => {
      const parsed = transcribeInputSchema.safeParse(input);
      if (!parsed.success) return invalid();
      const engine = engineFor(parsed.data.model);
      return engine ? attempt(() => transcribe(engine, parsed.data)) : unavailable();
    },
    transcribeClip: (input) => {
      const parsed = transcribeClipInputSchema.safeParse(input);
      if (!parsed.success) return invalid();
      const engine = engineFor(parsed.data.model);
      return engine ? engine.transcribe(parsed.data.audio, CLIP_FILE_NAME) : unavailable();
    },
    listModels: () =>
      attempt(() =>
        Promise.all(
          [...engines].map(async ([model, engine]) => ({
            model,
            builtIn: engine.builtIn ?? false,
            ...(await engine.status()),
          })),
        ),
      ),
    prepareModel: (model) => {
      const parsed = modelIdSchema.safeParse(model);
      if (!parsed.success) return invalid();
      const engine = engineFor(parsed.data);
      if (!engine) return unavailable();
      engine.prepare?.();
      return Promise.resolve({ success: true, data: null });
    },
    startModelSetup: (model) => {
      const parsed = localModelIdSchema.safeParse(model);
      if (!parsed.success) return invalid();
      return Promise.resolve(
        setup.start(parsed.data) ? { success: true, data: null } : { success: false, error: HANDLER_ERRORS.setupRunning },
      );
    },
    cancelModelSetup: () => {
      setup.cancel();
      return Promise.resolve({ success: true, data: null });
    },
    getSystemDictation: () => attempt(dictationStatus),
    setSystemDictation: (input) =>
      withValid(systemDictationSettingsSchema, input, async (valid) => {
        if (!(await systemDictation.updateSettings(valid))) throw new ShortcutTakenError();
        return dictationStatus();
      }),
    requestPastePermission: () =>
      attempt(async () => {
        await systemDictation.requestPastePermission();
        return null;
      }),
    openKeyboardSettings: () =>
      attempt(async () => {
        await systemDictation.openKeyboardSettings();
        return null;
      }),
    pauseDictationShortcut: (input) =>
      withValid(pauseDictationShortcutInputSchema, input, async ({ paused }) => {
        systemDictation.pauseShortcut(paused);
        return null;
      }),
    submitDictation,
    abandonDictation: (input) =>
      withValid(abandonDictationInputSchema, input, async ({ showing }) => {
        systemDictation.abandon(showing);
        return null;
      }),
    cancelDictation: () =>
      attempt(async () => {
        systemDictation.cancel();
        return null;
      }),
    getAppInfo: () => attempt(async () => about.info),
    openLink: (input) =>
      withValid(openLinkInputSchema, input, async ({ link }) => {
        await about.openUrl(LINK_URLS[link]);
        return null;
      }),
    openFeedback: (input) =>
      withValid(openFeedbackInputSchema, input, async (valid) => {
        await about.openUrl(about.feedbackUrl(valid));
        return null;
      }),
    openLicences: () =>
      attempt(async () => {
        await about.openLicences();
        return null;
      }),
    checkForUpdates: () => about.checkForUpdates(),
    getOnboarding: () => attempt(async () => ({ show: await onboarding.shouldShow() })),
    completeOnboarding: () =>
      attempt(async () => {
        await onboarding.complete();
        return null;
      }),
  };
}

function withValid<S extends z.ZodType, T>(
  schema: S,
  input: z.input<S>,
  task: (valid: z.output<S>) => Promise<T>,
): Promise<Result<T>> {
  const parsed = schema.safeParse(input);
  return parsed.success ? attempt(() => task(parsed.data)) : invalid();
}

async function attempt<T>(task: () => Promise<T>): Promise<Result<T>> {
  try {
    return { success: true, data: await task() };
  } catch (error) {
    const known = error instanceof Error ? knownError(error) : null;
    if (known) return { success: false, error: known };
    console.error("[ipc] handler failed:", error instanceof Error ? error.message : error);
    return { success: false, error: HANDLER_ERRORS.generic };
  }
}

/** The user-facing message for an expected failure; null for a real fault. */
function knownError(error: Error): string | null {
  if (error instanceof NoteNotFoundError) return HANDLER_ERRORS.notFound;
  if (error instanceof NoteStateError || error instanceof PasswordExistsError) return HANDLER_ERRORS.state;
  if (error instanceof VaultLockedError) return HANDLER_ERRORS.locked;
  if (error instanceof WrongPasswordError) return HANDLER_ERRORS.wrongPassword;
  if (error instanceof ImportTooLargeError) return HANDLER_ERRORS.tooLarge;
  if (error instanceof ShortcutTakenError) return DICTATION_ERRORS.shortcutTaken;
  return null;
}

function invalid<T>(): Promise<Result<T>> {
  return Promise.resolve({ success: false, error: HANDLER_ERRORS.invalid });
}

function unavailable<T>(): Promise<Result<T>> {
  return Promise.resolve({ success: false, error: HANDLER_ERRORS.noModel });
}
