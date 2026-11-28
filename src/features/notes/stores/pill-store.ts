import { create } from "zustand";
import { peakLevel, SILENT_PEAK } from "@/features/notes/lib/audio-level";
import { encodeWav } from "@/features/notes/lib/encode-wav";
import { joinSamples } from "@/features/notes/lib/join-samples";
import { microphoneErrorMessage, silentRecordingMessage } from "@/features/notes/lib/microphone-error";
import { startPcmCapture } from "@/features/notes/lib/pcm-capture";
import type { PcmCapture } from "@/features/notes/lib/pcm-capture";
import { TARGET_SAMPLE_RATE } from "@/features/notes/lib/to-mono-wav";
import { selectedModel, useEngineStore } from "@/features/notes/stores/engine-store";
import { useMicrophoneStore } from "@/features/notes/stores/microphone-store";
import { invokeDesktop } from "@/lib/desktop";
import { currentMessages } from "@/lib/i18n";
import { useLocaleStore } from "@/stores/locale-store";
import { MAX_SYSTEM_DICTATION_MS } from "@shared/schemas/system-dictation";
import type { ModelId } from "@shared/types/engine";
import type { PillView } from "@/features/notes/types/pill";
import type { DictationOutcome, PillCommand } from "@shared/types/system-dictation";

interface PillStore {
  view: PillView;
  /** Loudness of the last ~100 ms (0…1), for the level bars. */
  level: number;
  /**
   * An order from main: the shortcut starts or stops; "cancel" comes with
   * Escape, and whenever main hides the pill, so it comes back blank.
   */
  command: (command: PillCommand) => void;
  /** The user clicked the pill: main cancels, and tells the pill to drop the recording. */
  cancel: () => void;
}

/** One dictation's microphone and audio; not React state. */
interface Session {
  model: ModelId | null;
  capture: PcmCapture | null;
  chunks: Float32Array[];
  sampleCount: number;
  /** Told to stop: still listening for the tail, then sending. */
  stopping: boolean;
}

const MS_PER_SECOND = 1000;
/** Shorter than this is a slip of the shortcut, not speech. */
const MIN_SAMPLES = (TARGET_SAMPLE_RATE * 300) / MS_PER_SECOND;
/** Stop a little before main's cap, so the recording always fits. */
const AUTO_STOP_SAMPLES = (TARGET_SAMPLE_RATE * (MAX_SYSTEM_DICTATION_MS - 2000)) / MS_PER_SECOND;
/**
 * The last syllable is still on its way when the key comes up (the
 * microphone hands samples over in ~100 ms batches): keep listening this
 * long after being told to stop.
 */
export const STOP_TAIL_MS = 150;

let session: Session | null = null;
/** Counts main's cancels: a reply that comes back after one is stale. */
let cancels = 0;

function outcomeView(outcome: DictationOutcome): PillView {
  return outcome.kind === "cancelled" ? { kind: "idle" } : outcome;
}

/** Tells main there is nothing to transcribe; `showing` keeps the pill up while it says why. */
function abandon(showing: boolean): void {
  void invokeDesktop((api) => api.abandonDictation({ showing }));
}

/** The microphone and model the user chose in Settings, read again: they may have changed since the last time. */
async function catchUp(): Promise<void> {
  useLocaleStore.getState().reload();
  await Promise.all([useEngineStore.getState().sync(), useMicrophoneStore.getState().sync()]);
}

/**
 * The dictation pill's side of dictating into other apps. Main gives the
 * orders (the shortcut, Escape); the pill opens the microphone, keeps the
 * audio, and sends the whole recording back to be transcribed and pasted.
 */
export const usePillStore = create<PillStore>()((set) => {
  function fail(current: Session, message: string): void {
    if (session !== current) return;
    session = null;
    set({ view: { kind: "error", message }, level: 0 });
    abandon(true);
  }

  function receive(current: Session, samples: Float32Array): void {
    if (session !== current) return;
    current.chunks.push(samples);
    current.sampleCount += samples.length;
    set({ level: peakLevel(samples) });
    if (current.sampleCount >= AUTO_STOP_SAMPLES) void finish(false);
  }

  async function start(): Promise<void> {
    if (session) return;
    const current: Session = { model: null, capture: null, chunks: [], sampleCount: 0, stopping: false };
    session = current;
    set({ view: { kind: "starting" }, level: 0 });
    await catchUp();
    if (session !== current) return;

    const model = selectedModel(useEngineStore.getState());
    if (model?.kind !== "online") {
      fail(current, model?.kind === "offline" ? model.reason : currentMessages().errors.noModel);
      return;
    }
    current.model = model.model;
    // Load the model while the user speaks.
    useEngineStore.getState().prepare();

    const { microphones, selectedId } = useMicrophoneStore.getState();
    const microphone = microphones.find((candidate) => candidate.id === selectedId) ?? null;
    try {
      current.capture = await startPcmCapture(microphone, (samples) => receive(current, samples));
    } catch (error) {
      fail(current, microphoneErrorMessage(error instanceof DOMException ? error.name : ""));
      return;
    }
    if (session !== current) {
      // Stopped or cancelled while the microphone was opening.
      await current.capture.stop();
      return;
    }
    set({ view: { kind: "listening", startedAt: Date.now() } });
  }

  async function finish(tail: boolean): Promise<void> {
    const current = session;
    if (!current || current.stopping) return;
    current.stopping = true;
    if (tail && current.capture) await new Promise((resolve) => setTimeout(resolve, STOP_TAIL_MS));
    // Cancelled meanwhile.
    if (session !== current) return;
    session = null;
    await current.capture?.stop();
    set({ level: 0 });
    const audio = joinSamples(current.chunks, current.sampleCount);
    if (!current.model || audio.length < MIN_SAMPLES) {
      set({ view: { kind: "idle" } });
      abandon(false);
      return;
    }
    if (peakLevel(audio) < SILENT_PEAK) {
      set({ view: { kind: "error", message: silentRecordingMessage(current.capture?.label ?? null) } });
      abandon(true);
      return;
    }
    const model = current.model;
    const asked = cancels;
    set({ view: { kind: "transcribing" } });
    const result = await invokeDesktop((api) =>
      api.submitDictation({ audio: encodeWav(audio, TARGET_SAMPLE_RATE), model }),
    );
    // Main hid the pill meanwhile (it pasted, or was cancelled), or a new dictation is already listening.
    if (session || cancels !== asked) return;
    set({ view: result.success ? outcomeView(result.data) : { kind: "error", message: result.error } });
  }

  async function drop(): Promise<void> {
    const current = session;
    session = null;
    cancels += 1;
    set({ view: { kind: "idle" }, level: 0 });
    await current?.capture?.stop();
  }

  return {
    view: { kind: "idle" },
    level: 0,

    command: (command) => {
      if (command === "start") void start();
      else if (command === "stop") void finish(true);
      else void drop();
    },

    cancel: () => {
      void invokeDesktop((api) => api.cancelDictation());
    },
  };
});
