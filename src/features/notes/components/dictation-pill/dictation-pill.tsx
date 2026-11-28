"use client";

import { useMemo } from "react";
import { PillGlyph } from "@/features/notes/components/pill-glyph";
import { isMacPlatform } from "@/features/notes/lib/accelerators";
import { formatDuration } from "@/features/notes/lib/format";
import { pillText } from "@/features/notes/lib/pill-text";
import { useElapsed } from "@/features/notes/hooks/use-elapsed";
import { usePillCommands } from "@/features/notes/hooks/use-pill-commands";
import { usePillStore } from "@/features/notes/stores/pill-store";
import { useLocale } from "@/hooks/use-locale";
import { useMessages } from "@/hooks/use-messages";

/** Speech peaks sit around 0.05–0.5: a square root spreads them over the bars' height. */
const LEVEL_GAIN = 1.6;

/**
 * The floating pill shown while dictating into another app: it listens, then
 * transcribes, then says what happened if it couldn't paste. Its window never
 * takes focus; a click on it (or Escape, which main catches) cancels.
 */
export function DictationPill() {
  useLocale();
  usePillCommands();
  const view = usePillStore((state) => state.view);
  const level = usePillStore((state) => state.level);
  const cancel = usePillStore((state) => state.cancel);
  const elapsed = useElapsed(view.kind === "listening" ? view.startedAt : null);
  const mac = useMemo(() => isMacPlatform(), []);
  const m = useMessages();

  const text = pillText(view, m, mac);
  const notice = view.kind === "copied" || view.kind === "empty" || view.kind === "error";

  return (
    <main data-dictation-pill aria-label={m.pill.label} className="flex h-screen items-end justify-center px-2 pb-1.5">
      {view.kind === "idle" ? null : (
        <button
          type="button"
          onClick={cancel}
          title={m.pill.cancel}
          aria-label={`${text} · ${m.pill.cancel}`}
          className={`flex min-h-10 max-w-full cursor-pointer select-none items-center gap-2.5 bg-pill px-4 py-2 text-left text-[13px] font-medium leading-[18px] text-pill-ink shadow-[0_6px_24px_rgb(0_0_0/0.28)] ring-1 ring-pill-line ${
            notice ? "rounded-2xl" : "rounded-full"
          }`}
        >
          <PillGlyph view={view} loudness={Math.min(1, Math.sqrt(level) * LEVEL_GAIN)} />
          <span role="status" className={notice ? "line-clamp-3" : "whitespace-nowrap"}>
            {text}
          </span>
          {view.kind === "listening" ? (
            <span className="tabular-nums text-pill-muted">{formatDuration(elapsed)}</span>
          ) : null}
        </button>
      )}
    </main>
  );
}
