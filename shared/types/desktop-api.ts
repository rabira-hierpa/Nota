import type { AppInfo, OpenFeedbackInput, OpenLinkInput, UpdateCheck } from "@shared/types/about";
import type { CommandId } from "@shared/keymap";
import type { LocalModelId, ModelId, ModelStatus, SetupEvent } from "@shared/types/engine";
import type { SetLocaleInput } from "@shared/types/locale";
import type {
  AttachAudioInput,
  CreateNoteInput,
  CreateVoiceNoteInput,
  ExportNoteInput,
  LockStatus,
  Note,
  OpenedAudio,
  SetArchivedInput,
  SetFavoriteInput,
  SetLockedInput,
  SetPinnedInput,
  SetTrashedInput,
  TranscribeClipInput,
  TranscribeInput,
  UpdateNoteContentInput,
} from "@shared/types/note";
import type { Result } from "@shared/types/result";
import type {
  AbandonDictationInput,
  DictationOutcome,
  PauseDictationShortcutInput,
  PillCommand,
  SubmitDictationInput,
  SystemDictationSettings,
  SystemDictationStatus,
} from "@shared/types/system-dictation";

/** The API the preload script exposes as `window.desktop`. */
export interface DesktopApi {
  listNotes(): Promise<Result<Note[]>>;
  createNote(input: CreateNoteInput): Promise<Result<Note>>;
  /** A recording saved as a new note, waiting to be transcribed. */
  createVoiceNote(input: CreateVoiceNoteInput): Promise<Result<Note>>;
  updateNoteContent(input: UpdateNoteContentInput): Promise<Result<Note>>;
  setFavorite(input: SetFavoriteInput): Promise<Result<Note>>;
  /** Moves a note to the Trash, or back out of it. */
  setTrashed(input: SetTrashedInput): Promise<Result<Note>>;
  /** Deletes a note in the Trash for good, with its recording. */
  deleteNote(id: string): Promise<Result<{ id: string }>>;
  emptyTrash(): Promise<Result<{ ids: string[] }>>;
  setPinned(input: SetPinnedInput): Promise<Result<Note>>;
  setArchived(input: SetArchivedInput): Promise<Result<Note>>;
  /** Seals a note with the app password, or opens it for good. Needs the notes unlocked. */
  setLocked(input: SetLockedInput): Promise<Result<Note>>;
  /** A locked note's text, for the editor. Needs the notes unlocked. */
  openLockedNote(id: string): Promise<Result<Note>>;
  getLockStatus(): Promise<Result<LockStatus>>;
  /** Sets the app password, once; the notes are then unlocked. */
  setLockPassword(password: string): Promise<Result<LockStatus>>;
  unlockNotes(password: string): Promise<Result<LockStatus>>;
  /** Forgets the key: locked notes need the password again. */
  lockNotes(): Promise<Result<LockStatus>>;
  /** Saves an exported note where the user picks; false if they cancelled. */
  exportNote(input: ExportNoteInput): Promise<Result<{ saved: boolean }>>;
  attachAudio(input: AttachAudioInput): Promise<Result<Note>>;
  readAudio(id: string): Promise<Result<Uint8Array>>;
  /** Asks for a recording to transcribe (a file dialog); null if the user cancelled. */
  openAudioFile(): Promise<Result<OpenedAudio | null>>;
  /** Transcribes a note's recording; the transcript replaces the note's text. */
  transcribe(input: TranscribeInput): Promise<Result<Note>>;
  /** Dictation: text for one clip of speech, nothing stored. */
  transcribeClip(input: TranscribeClipInput): Promise<Result<string>>;
  /** The models on offer, in order of preference, each with its status. */
  listModels(): Promise<Result<ModelStatus[]>>;
  /** Starts loading a model before its first request, so speech isn't kept waiting. */
  prepareModel(model: ModelId): Promise<Result<null>>;
  /** Sets a model up (runtime and download, once); progress arrives through onSetupEvent. */
  startModelSetup(model: LocalModelId): Promise<Result<null>>;
  cancelModelSetup(): Promise<Result<null>>;
  /** Whether to show the setup guide now (a fresh install that hasn't finished it). */
  getOnboarding(): Promise<Result<{ show: boolean }>>;
  completeOnboarding(): Promise<Result<null>>;
  /** The interface's language, so the menu bar can be drawn in it. */
  setLocale(input: SetLocaleInput): Promise<Result<null>>;
  /** Dictation into other apps: its settings, and whether Nota can paste there. */
  getSystemDictation(): Promise<Result<SystemDictationStatus>>;
  /** Saves the settings and registers the shortcut; fails when another app holds it. */
  setSystemDictation(input: SystemDictationSettings): Promise<Result<SystemDictationStatus>>;
  /** Asks the system for what pasting and holding a key need (macOS: Accessibility), and opens its settings. */
  requestPastePermission(): Promise<Result<null>>;
  /** macOS: opens Keyboard settings, where the 🌐 fn key can be set to do nothing. */
  openKeyboardSettings(): Promise<Result<null>>;
  /** Holds the shortcut back while Settings records a new one. */
  pauseDictationShortcut(input: PauseDictationShortcutInput): Promise<Result<null>>;
  /** From the pill: the recording, transcribed whole and pasted into the app in front. */
  submitDictation(input: SubmitDictationInput): Promise<Result<DictationOutcome>>;
  /** From the pill: nothing to transcribe (no microphone, silence). */
  abandonDictation(input: AbandonDictationInput): Promise<Result<null>>;
  /** From the pill: the user clicked it to cancel. */
  cancelDictation(): Promise<Result<null>>;
  /** Nota's version and the system it runs on, for the About dialog. */
  getAppInfo(): Promise<Result<AppInfo>>;
  /** Opens one of the app's known web pages in the browser. */
  openLink(input: OpenLinkInput): Promise<Result<null>>;
  /** Opens a new GitHub issue in the browser, with the version and system filled in. */
  openFeedback(input: OpenFeedbackInput): Promise<Result<null>>;
  /** Opens the notice that credits the speech models and names their licences. */
  openLicences(): Promise<Result<null>>;
  /** Asks GitHub for the latest release. Runs only when the user clicks. */
  checkForUpdates(): Promise<Result<UpdateCheck>>;
}

/** Messages from the main process: menu commands, and "lock everything" when the Mac sleeps. */
export interface DesktopEvents {
  /** Returns a function that stops listening. */
  onCommand(listener: (command: CommandId) => void): () => void;
  /** Output from a model setup started with startModelSetup, then whether it worked. */
  onSetupEvent(listener: (event: SetupEvent) => void): () => void;
  /** The dictation pill's orders: start listening, stop and send, or cancel. */
  onPillCommand(listener: (command: PillCommand) => void): () => void;
  /** A note main made itself: a dictation kept as a note. */
  onNoteAdded(listener: (note: Note) => void): () => void;
}
