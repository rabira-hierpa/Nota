import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keepDictation, wavDurationMs } from "@main/lib/keep-dictation";
import { NotesRepo } from "@main/lib/notes-repo";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "nota-keep-"));
});

afterEach(() => rm(dir, { recursive: true, force: true }));

describe("keepDictation", () => {
  it("keeps the recording and its text as a transcribed voice note", async () => {
    const repo = new NotesRepo(path.join(dir, "notes"));
    // Two seconds of 16 kHz mono 16-bit audio, after the 44-byte header.
    const audio = new Uint8Array(44 + 64_000);
    const note = await keepDictation(repo, { audio, text: "ሰላም ዓለም።", model: "hohe" });
    expect(note.text).toBe("ሰላም ዓለም።");
    expect(note.audio).toMatchObject({ durationMs: 2000, transcription: { status: "done", model: "hohe" } });
    expect(new Uint8Array(await repo.readAudio(note.id))).toEqual(audio);
    expect((await repo.list()).map(({ id }) => id)).toEqual([note.id]);
  });
});

describe("wavDurationMs", () => {
  it("reads the length from the size, and is never zero", () => {
    expect(wavDurationMs(new Uint8Array(44 + 16_000))).toBe(500);
    expect(wavDurationMs(new Uint8Array(45))).toBe(1);
  });
});
