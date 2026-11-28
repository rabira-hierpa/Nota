import type { PillView } from "@/features/notes/types/pill";
import type { Messages } from "@/lib/i18n";

/** What the pill says in each state, in the interface's language. */
export function pillText(view: PillView, m: Pick<Messages, "pill" | "translate">, mac: boolean): string {
  const paste = mac ? "⌘V" : "Ctrl+V";
  switch (view.kind) {
    case "idle":
      return "";
    case "starting":
      return m.pill.starting;
    case "listening":
      return m.pill.listening;
    case "transcribing":
      return m.pill.transcribing;
    case "pasted":
      return m.pill.pasted;
    case "empty":
      return m.pill.empty;
    case "error":
      return m.translate(view.message);
    case "copied":
      if (view.reason === "permission") return m.pill.copiedPermission(paste);
      if (view.reason === "noTool") return m.pill.copiedNoTool(paste);
      return m.pill.copied(paste);
  }
}
