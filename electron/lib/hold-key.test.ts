import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HoldKeyListener, MAX_RESTARTS, RESTART_DELAY_MS } from "@main/lib/hold-key";
import type { StartListener } from "@main/lib/hold-key";

/** A key listener that says what the test tells it to. */
interface FakeListener {
  args: readonly string[];
  say: (line: string) => void;
  exit: () => void;
  stopped: boolean;
}

let started: FakeListener[];
let events: string[];

const start: StartListener = (args) => {
  let onLine: (line: string) => void = () => undefined;
  let onExit: () => void = () => undefined;
  const fake: FakeListener = { args, say: (line) => onLine(line), exit: () => onExit(), stopped: false };
  started.push(fake);
  return {
    onLine: (listener) => {
      onLine = listener;
    },
    onExit: (listener) => {
      onExit = listener;
    },
    stop: () => {
      fake.stopped = true;
    },
  };
};

function listener(startWith: StartListener | null = start): HoldKeyListener {
  return new HoldKeyListener(startWith, {
    down: () => events.push("down"),
    up: () => events.push("up"),
    interrupted: () => events.push("interrupted"),
  });
}

function latest(): FakeListener {
  const fake = started.at(-1);
  if (!fake) throw new Error("No key listener was started.");
  return fake;
}

beforeEach(() => {
  vi.useFakeTimers();
  started = [];
  events = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("HoldKeyListener", () => {
  it("watches fn by its key code and flag, and passes on when it goes down and up", () => {
    const subject = listener();
    subject.watch("Fn");
    expect(latest().args).toEqual(["63", String(0x80_0000)]);
    latest().say("ready");
    latest().say("down");
    latest().say("up");
    expect(events).toEqual(["down", "up"]);
  });

  it("needs permission until the listener says it is listening", () => {
    const subject = listener();
    subject.watch("Fn");
    expect(subject.status).toBe("needsPermission");
    latest().say("needs-permission");
    expect(subject.status).toBe("needsPermission");
    latest().say("ready");
    expect(subject.status).toBe("ready");
  });

  it("is unavailable without a key listener (other systems, or a build without one)", () => {
    const subject = listener(null);
    subject.watch("Fn");
    expect(subject.status).toBe("unavailable");
    expect(started).toEqual([]);
  });

  it("passes on another key pressed while held, and only then", () => {
    const subject = listener();
    subject.watch("RightOption");
    latest().say("other");
    latest().say("down");
    latest().say("other");
    expect(events).toEqual(["down", "interrupted"]);
  });

  it("ignores what it doesn't understand", () => {
    const subject = listener();
    subject.watch("Fn");
    latest().say("hello");
    latest().say("");
    latest().say("up");
    expect(events).toEqual([]);
  });

  it("switches keys with a new listener, letting go of a key that was held", () => {
    const subject = listener();
    subject.watch("Fn");
    latest().say("down");
    subject.watch("RightCommand");
    expect(started[0]?.stopped).toBe(true);
    expect(events).toEqual(["down", "up"]);
    expect(latest().args).toEqual(["54", "16"]);
    subject.watch(null);
    expect(latest().stopped).toBe(true);
    expect(started).toHaveLength(2);
  });

  it("restarts a listener that stops, lets go of a held key, and gives up after a few tries in a row", () => {
    const subject = listener();
    subject.watch("Fn");
    latest().say("down");
    for (let attempt = 1; attempt <= MAX_RESTARTS; attempt += 1) {
      latest().exit();
      vi.advanceTimersByTime(RESTART_DELAY_MS * attempt);
      expect(started).toHaveLength(attempt + 1);
    }
    expect(events).toEqual(["down", "up"]);
    latest().exit();
    vi.advanceTimersByTime(RESTART_DELAY_MS * (MAX_RESTARTS + 1));
    expect(started).toHaveLength(MAX_RESTARTS + 1);
    expect(subject.status).toBe("unavailable");
  });

  it("counts restarts afresh once a listener is listening again", () => {
    const subject = listener();
    subject.watch("Fn");
    for (let round = 0; round < MAX_RESTARTS * 2; round += 1) {
      latest().exit();
      vi.advanceTimersByTime(RESTART_DELAY_MS);
      latest().say("ready");
    }
    expect(subject.status).toBe("ready");
  });

  it("stops the listener when disposed, and starts none after", () => {
    const subject = listener();
    subject.watch("Fn");
    latest().exit();
    subject.dispose();
    vi.advanceTimersByTime(RESTART_DELAY_MS * MAX_RESTARTS);
    expect(started).toHaveLength(1);
  });
});
