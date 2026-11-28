import type { NotesRepo } from "@main/lib/notes-repo";
import type { Dictation } from "@main/lib/system-dictation";
import { WAV_BYTES_PER_SECOND, WAV_HEADER_BYTES } from "@shared/schemas/note";
import type { Note } from "@shared/types/note";

const MS_PER_SECOND = 1000;

/** How long a 16 kHz mono 16-bit WAV plays. */
export function wavDurationMs(audio: Uint8Array): number {
  const seconds = Math.max(0, audio.byteLength - WAV_HEADER_BYTES) / WAV_BYTES_PER_SECOND;
  return Math.max(1, Math.round(seconds * MS_PER_SECOND));
}

/**
 * Keeps a dictation as a voice note, already transcribed: its recording, and
 * the text that was pasted. Together they are a history of what was said.
 */
export async function keepDictation(repo: NotesRepo, { audio, text, model }: Dictation): Promise<Note> {
  const note = await repo.createVoice({ audio, durationMs: wavDurationMs(audio) });
  return repo.setTranscription(note.id, { status: "done", transcribedAt: new Date().toISOString(), model }, text);
}
