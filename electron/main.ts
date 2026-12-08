import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { app, BrowserWindow, dialog, globalShortcut, Menu, nativeTheme, powerMonitor, session, shell, utilityProcess } from "electron";
import { createDesktopHandlers } from "@main/ipc/desktop-handlers";
import type { AboutControls, PickAudioFile, SaveExport } from "@main/ipc/desktop-handlers";
import { registerIpc } from "@main/ipc/register-ipc";
import { AmharicModelEngine } from "@main/lib/amharic-model-engine";
import { buildAppMenu } from "@main/lib/app-menu";
import { checkForUpdates } from "@main/lib/check-for-updates";
import { feedbackUrl, systemLabel } from "@main/lib/feedback";
import { APP_ORIGIN, registerAppSchemePrivileges, serveStaticExport } from "@main/lib/app-protocol";
import { readAvailableModels, readLocalModelConfig, readVoiceStudioConfig } from "@main/lib/config";
import { resolveDataFolder } from "@main/lib/data-folder";
import { DictationPillWindow } from "@main/lib/dictation-pill";
import { DictationSettings } from "@main/lib/dictation-settings";
import { DictationShortcuts } from "@main/lib/dictation-shortcuts";
import { safeFileName } from "@main/lib/file-name";
import { HoldKeyListener, spawnKeyListener } from "@main/lib/hold-key";
import type { StartListener } from "@main/lib/hold-key";
import { keepDictation } from "@main/lib/keep-dictation";
import { importLegacyRecordings } from "@main/lib/legacy-recordings";
import { fnKeyTaken, openKeyboardSettings } from "@main/lib/mac-keyboard";
import { ModelSetup } from "@main/lib/model-setup";
import { Onboarding } from "@main/lib/onboarding";
import { NoteVault } from "@main/lib/note-vault";
import { NotesRepo } from "@main/lib/notes-repo";
import { allowMicrophoneOnly } from "@main/lib/permissions";
import { SystemDictation } from "@main/lib/system-dictation";
import { pasteAccess, pasteIntoFrontApp, requestPastePermission } from "@main/lib/system-paste";
import type { TranscriptionEngine } from "@main/lib/transcription-engine";
import { isTrustedUrl, originOf } from "@main/lib/trusted-origin";
import { VoiceStudioClient } from "@main/lib/voice-studio";
import { BuiltInHoheEngine, parseWorkerReply } from "@main/speech/built-in-hohe-engine";
import type { SpeechWorker } from "@main/speech/built-in-hohe-engine";
import { findBuiltInSpeech } from "@main/speech/built-in-speech";
import { COMMAND_CHANNEL, NOTE_ADDED_CHANNEL, SETUP_CHANNEL } from "@shared/ipc-channels";
import type { CommandId } from "@shared/keymap";
import { REPOSITORY_URL } from "@shared/links";
import { IMPORT_AUDIO_EXTENSIONS } from "@shared/schemas/note";
import type { ModelId } from "@shared/types/engine";
import type { Locale } from "@shared/types/locale";
import type { ExportFormat } from "@shared/types/note";

// `npm run dev` points this at the Next dev server; otherwise the static
// export in out/ is served over app://.
const devRendererUrl = process.env.ELECTRON_RENDERER_URL;
const trustedOrigin = (devRendererUrl && originOf(devRendererUrl)) || APP_ORIGIN;

const APP_NAME = "Nota";
// Matches the editor's paper colour in each theme, so the window never flashes white.
const BACKGROUND = { light: "#fbfcf9", dark: "#151b17" } as const;
const EXPORT_FILTERS: Record<ExportFormat, { name: string; extensions: string[] }> = {
  md: { name: "Markdown", extensions: ["md"] },
  html: { name: "Web page", extensions: ["html"] },
  txt: { name: "Plain text", extensions: ["txt"] },
};

let mainWindow: BrowserWindow | null = null;
/** Dictation into other apps; the menu item reaches it here. Made once the app is ready. */
let systemDictation: SystemDictation | null = null;

// Lets e2e tests (and anyone keeping test data apart) use a throwaway
// profile, or a throwaway parent folder to exercise the move from the old name.
if (process.env.STT_APP_DATA_DIR) app.setPath("appData", process.env.STT_APP_DATA_DIR);
app.setPath("userData", process.env.STT_USER_DATA_DIR || resolveDataFolder(app.getPath("appData")));

if (!app.isPackaged) {
  const envFile = path.join(app.getAppPath(), ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}

registerAppSchemePrivileges();

// Wayland gives global shortcuts only through the desktop portal.
if (process.platform === "linux") app.commandLine.appendSwitch("enable-features", "GlobalShortcutsPortal");

/** A page of the renderer: the dev server's, or the static export's over app://. */
function rendererUrl(route: string): string {
  return new URL(route, devRendererUrl ?? APP_ORIGIN).toString();
}

/** Where the files that ship beside the app live: resources/ when packaged, the repo in development. */
function bundled(packagedDir: string, repoDir: string): string {
  return app.isPackaged ? path.join(process.resourcesPath, packagedDir) : path.join(app.getAppPath(), repoDir);
}

/** Nota's key listener, for holding a key to dictate: macOS only, and only where the build made it. */
function keyListener(): StartListener | null {
  if (process.platform !== "darwin") return null;
  const binary = path.join(bundled("native", "dist-native"), "nota-key-listener");
  return existsSync(binary) ? spawnKeyListener(binary) : null;
}

/** The built-in models run in a utility process of their own (electron/speech/speech-worker.ts). */
function startSpeechWorker(modelsDir: string): SpeechWorker {
  const child = utilityProcess.fork(path.join(__dirname, "speech-worker.js"), [`--models=${modelsDir}`], {
    serviceName: "Nota speech",
  });
  return {
    postMessage: (message) => child.postMessage(message),
    onMessage: (listener) => child.on("message", (data) => listener(parseWorkerReply(data))),
    onExit: (listener) => child.on("exit", listener),
    kill: () => {
      child.kill();
    },
  };
}

/** Hohe built in, where this computer can run it; elsewhere only the Python setup can run Hohe. */
const builtInSpeech = findBuiltInSpeech({
  modelsDir: bundled("models", "models"),
  nodeModulesDir: bundled("node_modules", "node_modules"),
  platform: process.platform,
  arch: process.arch,
  osRelease: os.release(),
  exists: existsSync,
  env: process.env,
});

function createEngine(model: ModelId): TranscriptionEngine {
  if (model === "voicestudio") return new VoiceStudioClient(readVoiceStudioConfig());
  if (model === "hohe" && builtInSpeech) return new BuiltInHoheEngine(() => startSpeechWorker(builtInSpeech));
  // The Python helper ships beside the app (extraResources) when packaged.
  const helperDir = app.isPackaged
    ? path.join(process.resourcesPath, "python")
    : path.join(app.getAppPath(), "electron", "python");
  return new AmharicModelEngine(readLocalModelConfig(model, { userData: app.getPath("userData"), helperDir }));
}

/** Runs a command in the renderer: from the menu, or when the Mac locks or sleeps. Dictating into any app is main's own. */
/** The About dialog's facts, its links and the models' notice. */
function aboutControls(): AboutControls {
  const info = { version: app.getVersion(), system: systemLabel(process.platform, process.getSystemVersion(), process.arch) };
  return {
    info,
    openUrl: (url) => shell.openExternal(url),
    feedbackUrl: (input) => feedbackUrl({ ...input, ...info }),
    openLicences: async () => {
      const notice = path.join(bundled("models", "models"), "NOTICE");
      // A build without the models (an Intel Mac) has no notice: the README's credits say the same.
      if (!existsSync(notice)) return shell.openExternal(`${REPOSITORY_URL}#credits`);
      const failed = await shell.openPath(notice);
      if (failed) throw new Error(failed);
    },
    checkForUpdates: () => checkForUpdates(info.version),
  };
}

function sendCommand(command: CommandId): void {
  if (command === "dictateAnywhere") {
    systemDictation?.toggle();
    return;
  }
  const target = BrowserWindow.getFocusedWindow() ?? mainWindow;
  target?.webContents.send(COMMAND_CHANNEL, command);
}

/** Asks where to save an export. e2e tests set STT_EXPORT_DIR to skip the dialog. */
const saveExport: SaveExport = async ({ title, format, data }) => {
  const name = `${safeFileName(title)}.${format}`;
  const testDir = process.env.STT_EXPORT_DIR;
  if (testDir) {
    await writeFile(path.join(testDir, name), data, "utf8");
    return true;
  }
  const options = { defaultPath: path.join(app.getPath("documents"), name), filters: [EXPORT_FILTERS[format]] };
  const result = mainWindow ? await dialog.showSaveDialog(mainWindow, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return false;
  await writeFile(result.filePath, data, "utf8");
  return true;
};

/** Asks for a recording to transcribe. e2e tests set NOTA_IMPORT_AUDIO to a file to skip the dialog. */
const pickAudioFile: PickAudioFile = async () => {
  const testFile = process.env.NOTA_IMPORT_AUDIO;
  if (testFile) return testFile;
  const options: Electron.OpenDialogOptions = {
    title: "Transcribe a recording",
    buttonLabel: "Transcribe",
    defaultPath: app.getPath("documents"),
    properties: ["openFile"],
    filters: [{ name: "Recordings", extensions: [...IMPORT_AUDIO_EXTENSIONS] }],
  };
  const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
  return result.canceled ? null : (result.filePaths[0] ?? null);
};

/** The main window; `onLoaded` runs once its page has loaded. */
function createWindow(onLoaded: () => void): void {
  const window = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 760,
    minHeight: 480,
    title: APP_NAME,
    backgroundColor: nativeTheme.shouldUseDarkColors ? BACKGROUND.dark : BACKGROUND.light,
    // Bear-style: the traffic lights sit in the sidebar, which doubles as the title bar.
    ...(process.platform === "darwin"
      ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 18, y: 18 } }
      : {}),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  mainWindow = window;
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
    // The hidden dictation pill would keep the app alive with no window to show. A Mac app stays in the Dock.
    if (process.platform !== "darwin") app.quit();
  });
  window.once("ready-to-show", () => window.show());
  window.webContents.once("did-finish-load", onLoaded);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedUrl(url, trustedOrigin)) event.preventDefault();
  });

  window.loadURL(rendererUrl("/")).catch((error: Error) => {
    console.error("[main] failed to load the renderer:", error.message);
  });
}

async function openNotes(vault: NoteVault): Promise<NotesRepo> {
  const userData = app.getPath("userData");
  const repo = new NotesRepo(path.join(userData, "notes"), { vault });
  try {
    const imported = await importLegacyRecordings(path.join(userData, "recordings"), repo);
    if (imported > 0) console.info(`[main] turned ${imported} recordings into notes`);
  } catch (error) {
    // The recordings stay where they are; the import runs again next launch.
    console.error("[main] couldn't import the old recordings:", error instanceof Error ? error.message : error);
  }
  return repo;
}

app
  .whenReady()
  .then(async () => {
    if (!devRendererUrl) serveStaticExport(path.join(app.getAppPath(), "out"));
    allowMicrophoneOnly(session.defaultSession, trustedOrigin);

    const vault = new NoteVault(path.join(app.getPath("userData"), "vault.json"));
    const repo = await openNotes(vault);
    const engines = new Map(readAvailableModels().map((model) => [model, createEngine(model)] as const));
    app.on("will-quit", () => engines.forEach((engine) => engine.dispose?.()));
    const userData = app.getPath("userData");
    const setup = new ModelSetup(
      bundled("setup", "scripts"),
      userData,
      (event) => mainWindow?.webContents.send(SETUP_CHANNEL, event),
    );
    app.on("will-quit", () => setup.cancel());
    // e2e tests turn the guide off (NOTA_ONBOARDING=off) to start from an empty library.
    const onboarding = new Onboarding(
      path.join(userData, "onboarded"),
      async () => (await repo.list()).length > 0,
      process.env.NOTA_ONBOARDING === "off",
    );
    // The menu starts in English and follows the language the renderer reports (Settings → Language).
    let locale: Locale = "en";
    const pill = new DictationPillWindow({
      url: rendererUrl("/dictation"),
      preload: path.join(__dirname, "preload.js"),
      trustedOrigin,
    });
    const dictation = new SystemDictation({
      pill,
      setCancelKey: (active) => shortcuts.setCancelKey(active),
      paste: pasteIntoFrontApp,
      keepAsNotes: () => dictationSettings.get().keepAsNotes,
      keep: async (spoken) => {
        const note = await keepDictation(repo, spoken);
        mainWindow?.webContents.send(NOTE_ADDED_CHANNEL, note);
      },
    });
    const shortcuts = new DictationShortcuts(globalShortcut, {
      toggle: () => dictation.toggle(),
      cancel: () => dictation.cancel(),
    });
    const holdKey = new HoldKeyListener(keyListener(), {
      down: () => dictation.holdDown(),
      up: () => dictation.holdUp(),
      interrupted: () => dictation.holdInterrupted(),
    });
    const applyMenu = () => {
      const { enabled, accelerator } = dictationSettings.get();
      const menu = buildAppMenu(sendCommand, {
        development: !app.isPackaged,
        locale,
        dictationAccelerator: enabled ? accelerator : null,
      });
      Menu.setApplicationMenu(menu);
    };
    // The pill loads only after the main window's page: it starts faster, and stays the
    // first page an e2e test sees (Playwright doesn't promise the order pages appear in).
    let mainLoaded = false;
    const preparePill = () => {
      if (mainLoaded && dictationSettings.get().enabled) pill.prepare();
    };
    const dictationSettings = new DictationSettings(
      path.join(userData, "dictation.json"),
      (accelerator) => shortcuts.use(accelerator),
      ({ enabled, holdKey: key }) => {
        applyMenu();
        preparePill();
        holdKey.watch(enabled ? key : null);
      },
    );
    systemDictation = dictation;
    app.on("will-quit", () => {
      dictation.dispose();
      holdKey.dispose();
      shortcuts.dispose();
      globalShortcut.unregisterAll();
    });
    registerIpc(
      createDesktopHandlers({
        repo,
        engines,
        vault,
        saveExport,
        pickAudioFile,
        setup,
        onboarding,
        onLocale: (chosen) => {
          locale = chosen;
          applyMenu();
        },
        systemDictation: {
          settings: () => dictationSettings.get(),
          updateSettings: (settings) => dictationSettings.update(settings),
          pasteAccess,
          holdAccess: () => holdKey.status,
          fnKeyTaken,
          requestPastePermission,
          openKeyboardSettings,
          pauseShortcut: (paused) => shortcuts.pause(paused),
          submit: (spoken, transcribe) => dictation.submit(spoken, transcribe),
          abandon: (showing) => dictation.abandon(showing),
          cancel: () => dictation.cancel(),
        },
        about: aboutControls(),
      }),
      trustedOrigin,
    );
    applyMenu();
    // Locked notes close when the Mac locks or sleeps, as in Bear.
    const lockAll = () => {
      vault.lock();
      sendCommand("lockAll");
    };
    powerMonitor.on("lock-screen", lockAll);
    powerMonitor.on("suspend", lockAll);

    createWindow(() => {
      mainLoaded = true;
      preparePill();
    });
    await dictationSettings.load();
    app.on("activate", () => {
      // The hidden pill counts as a window: look for the main one.
      if (!mainWindow) createWindow(preparePill);
    });
  })
  .catch((error: Error) => {
    console.error("[main] startup failed:", error.message);
    app.quit();
  });

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
