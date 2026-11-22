"use client";

import { useEffect } from "react";
import { usePillStore } from "@/features/notes/stores/pill-store";
import { subscribeToPillCommands } from "@/lib/desktop";

/** The pill takes its orders from main: the shortcut, Escape, and a cancel each time main hides it. */
export function usePillCommands(): void {
  const command = usePillStore((state) => state.command);
  useEffect(() => subscribeToPillCommands(command), [command]);
}
