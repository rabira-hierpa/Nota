"use client";

import { useEffect } from "react";
import { useNotesStore } from "@/features/notes/stores/notes-store";
import { subscribeToAddedNotes } from "@/lib/desktop";

/** Loads the saved notes from the main process once, on first mount, and takes in the notes main adds later. */
export function useLoadNotes(): void {
  const loadNotes = useNotesStore((state) => state.loadNotes);
  const receiveNote = useNotesStore((state) => state.receiveNote);
  const idle = useNotesStore((state) => state.load.kind === "idle");

  useEffect(() => {
    if (idle) void loadNotes();
  }, [idle, loadNotes]);

  useEffect(() => subscribeToAddedNotes(receiveNote), [receiveNote]);
}
