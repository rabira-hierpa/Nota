import { AlertCircle, Check, Copy01, Loading02 } from "@untitledui/icons";
import type { PillView } from "@/features/notes/types/pill";

interface PillGlyphProps {
  view: PillView;
  /** How loud the microphone is now, 0…1. */
  loudness: number;
}

/** The level bars' shape: tallest in the middle. */
const BAR_WEIGHTS = [0.45, 0.75, 1, 0.75, 0.45] as const;
const BAR_MIN_PX = 3;
const BAR_RANGE_PX = 15;

/** What leads the pill's words: a live microphone level, a spinner, or what happened. */
export function PillGlyph({ view, loudness }: PillGlyphProps) {
  switch (view.kind) {
    case "starting":
    case "listening":
      return (
        <>
          <span
            aria-hidden
            className={`size-2 shrink-0 rounded-full ${view.kind === "listening" ? "animate-record-pulse bg-record" : "bg-pill-muted"}`}
          />
          <span aria-hidden className="flex h-[18px] items-center gap-[3px]">
            {BAR_WEIGHTS.map((weight, index) => (
              <span
                key={index}
                className="w-[3px] rounded-full bg-pill-ink transition-[height] duration-100"
                style={{ height: `${BAR_MIN_PX + loudness * weight * BAR_RANGE_PX}px` }}
              />
            ))}
          </span>
        </>
      );
    case "transcribing":
      return <Loading02 aria-hidden className="size-4 shrink-0 animate-spin" />;
    case "pasted":
      return <Check aria-hidden className="size-4 shrink-0 text-pill-accent" />;
    case "copied":
      return <Copy01 aria-hidden className="size-4 shrink-0 text-pill-accent" />;
    case "empty":
    case "error":
      return <AlertCircle aria-hidden className="size-4 shrink-0 text-pill-warn" />;
    case "idle":
      return null;
  }
}
