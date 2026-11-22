import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPcmCapture } from "@/features/notes/lib/pcm-capture";
import { useEngineStore } from "@/features/notes/stores/engine-store";
import { STOP_TAIL_MS, usePillStore } from "@/features/notes/stores/pill-store";
import type { Microphone } from "@/features/notes/types/microphone";
import { en } from "@/lib/i18n/en";
import type { DesktopApi } from "@shared/types/desktop-api";
import type { ModelStatus } from "@shared/types/engine";
import type { Result } from "@shared/types/result";
import type { AbandonDictationInput, DictationOutcome, SubmitDictationInput } from "@shared/types/system-dictation";

const microphone = vi.hoisted(() => ({
  emit: (_samples: Float32Array) => undefined as void,
  stop: vi.fn(async () => undefined),
}));

vi.mock("@/features/notes/lib/pcm-capture", () => ({
  startPcmCapture: vi.fn(async (_microphone: Microphone | null, onSamples: (samples: Float32Array) => void) => {
    microphone.emit = onSamples;
    return { label: "Test mic", stop: microphone.stop };
  }),
}));

const RATE = 16_000;
const hohe: ModelStatus = { model: "hohe", builtIn: true, kind: "online" };

let models: ModelStatus[];
let submitted: SubmitDictationInput[];
let abandoned: AbandonDictationInput[];
/** Main's answer; a promise holds it back. */
let reply: Result<DictationOutcome> | Promise<Result<DictationOutcome>>;
let cancels: number;

function speak(ms: number, level = 0.1): void {
  const audio = Float32Array.from({ length: (RATE * ms) / 1000 }, (_, index) => (index % 2 === 0 ? level : -level));
  for (let offset = 0; offset < audio.length; offset += 1600) microphone.emit(audio.slice(offset, offset + 1600));
}

function fakeDesktop(): Partial<DesktopApi> {
  return {
    listModels: async () => ({ success: true, data: models }),
    prepareModel: async () => ({ success: true, data: null }),
    submitDictation: async (input) => {
      submitted.push(input);
      return reply;
    },
    abandonDictation: async (input) => {
      abandoned.push(input);
      return { success: true, data: null };
    },
    cancelDictation: async () => {
      cancels += 1;
      return { success: true, data: null };
    },
  };
}

/** Lets the store's chain of promises (catching up, opening the microphone, sending) run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function listen(): Promise<void> {
  usePillStore.getState().command("start");
  await settle();
  expect(usePillStore.getState().view.kind).toBe("listening");
}

/** Stops, and waits out the moment the pill keeps listening for the last syllable. */
async function stop(): Promise<void> {
  usePillStore.getState().command("stop");
  await new Promise((resolve) => setTimeout(resolve, STOP_TAIL_MS + 10));
  await settle();
}

beforeEach(() => {
  models = [hohe];
  submitted = [];
  abandoned = [];
  reply = { success: true, data: { kind: "pasted" } };
  cancels = 0;
  usePillStore.setState(usePillStore.getInitialState());
  useEngineStore.setState({ state: { kind: "checking" }, chosen: null });
  vi.stubGlobal("window", { desktop: fakeDesktop() });
});

afterEach(async () => {
  usePillStore.getState().command("cancel");
  await settle();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("the dictation pill", () => {
  it("listens, then sends the whole recording to be transcribed and pasted", async () => {
    await listen();
    speak(1000);
    expect(usePillStore.getState().level).toBeCloseTo(0.1);
    await stop();
    expect(microphone.stop).toHaveBeenCalled();
    expect(submitted).toHaveLength(1);
    expect(submitted[0]?.model).toBe("hohe");
    // A 16 kHz mono WAV: 44-byte header and two bytes a sample.
    expect(submitted[0]?.audio.byteLength).toBe(44 + RATE * 2);
    expect(usePillStore.getState().view).toEqual({ kind: "pasted" });
  });

  it("shows that the text was only copied, and why", async () => {
    reply = { success: true, data: { kind: "copied", reason: "permission" } };
    await listen();
    speak(800);
    await stop();
    expect(usePillStore.getState().view).toEqual({ kind: "copied", reason: "permission" });
  });

  it("shows main's message when the model failed", async () => {
    reply = { success: false, error: "Hohe stopped unexpectedly. Try again." };
    await listen();
    speak(800);
    await stop();
    expect(usePillStore.getState().view).toEqual({ kind: "error", message: "Hohe stopped unexpectedly. Try again." });
  });

  it("sends nothing for a slip of the shortcut, and lets main hide the pill at once", async () => {
    await listen();
    speak(100);
    await stop();
    expect(submitted).toEqual([]);
    expect(abandoned).toEqual([{ showing: false }]);
    expect(usePillStore.getState().view).toEqual({ kind: "idle" });
  });

  it("names the microphone when it recorded only silence", async () => {
    await listen();
    speak(1000, 0);
    await stop();
    expect(submitted).toEqual([]);
    expect(abandoned).toEqual([{ showing: true }]);
    expect(usePillStore.getState().view).toEqual({ kind: "error", message: en.errors.microphone.silentFrom("Test mic") });
  });

  it("doesn't open the microphone when the chosen model can't run", async () => {
    models = [{ model: "hohe", builtIn: false, kind: "offline", reason: "Hohe isn't set up yet." }];
    usePillStore.getState().command("start");
    await settle();
    expect(startPcmCapture).not.toHaveBeenCalled();
    expect(usePillStore.getState().view).toEqual({ kind: "error", message: "Hohe isn't set up yet." });
    expect(abandoned).toEqual([{ showing: true }]);
  });

  it("explains a blocked microphone", async () => {
    vi.mocked(startPcmCapture).mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
    usePillStore.getState().command("start");
    await settle();
    expect(usePillStore.getState().view).toEqual({ kind: "error", message: en.errors.microphone.blocked });
  });

  it("keeps what arrives just after the key comes up: the end of the last word", async () => {
    await listen();
    speak(800);
    usePillStore.getState().command("stop");
    speak(100);
    expect(submitted).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, STOP_TAIL_MS + 10));
    await settle();
    expect(submitted[0]?.audio.byteLength).toBe(44 + ((RATE * 900) / 1000) * 2);
  });

  it("drops the recording when cancelled while it listens for that end", async () => {
    await listen();
    speak(800);
    usePillStore.getState().command("stop");
    usePillStore.getState().command("cancel");
    await new Promise((resolve) => setTimeout(resolve, STOP_TAIL_MS + 10));
    await settle();
    expect(submitted).toEqual([]);
    expect(usePillStore.getState().view).toEqual({ kind: "idle" });
  });

  it("drops the recording when main cancels it", async () => {
    await listen();
    speak(1000);
    usePillStore.getState().command("cancel");
    await settle();
    expect(microphone.stop).toHaveBeenCalled();
    expect(submitted).toEqual([]);
    expect(usePillStore.getState().view).toEqual({ kind: "idle" });
  });

  it("asks main to cancel when clicked", () => {
    usePillStore.getState().cancel();
    expect(cancels).toBe(1);
  });

  it("forgets a message once main hides the pill", async () => {
    usePillStore.setState({ view: { kind: "empty" } });
    usePillStore.getState().command("cancel");
    await settle();
    expect(usePillStore.getState().view).toEqual({ kind: "idle" });
  });

  it("stays blank when the reply comes back after main hid the pill (it pasted)", async () => {
    let answer: (result: Result<DictationOutcome>) => void = () => undefined;
    reply = new Promise((resolve) => (answer = resolve));
    await listen();
    speak(800);
    await stop();
    expect(usePillStore.getState().view).toEqual({ kind: "transcribing" });
    usePillStore.getState().command("cancel");
    answer({ success: true, data: { kind: "pasted" } });
    await settle();
    expect(usePillStore.getState().view).toEqual({ kind: "idle" });
  });
});
