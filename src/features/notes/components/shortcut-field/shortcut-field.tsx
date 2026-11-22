"use client";

import { useEffect, useId, useMemo, useState } from "react";
import type { KeyboardEvent } from "react";
import { acceleratorFromPress, formatAccelerator, isMacPlatform } from "@/features/notes/lib/accelerators";
import { useSystemDictationStore } from "@/features/notes/stores/system-dictation-store";
import { useMessages } from "@/hooks/use-messages";
import { isDictationAccelerator } from "@shared/schemas/system-dictation";

interface ShortcutFieldProps {
  label: string;
  /** What the shortcut does, shown under it unless a recording hint is. */
  description: string;
  accelerator: string;
  onChange: (accelerator: string) => void;
}

/**
 * Records the dictation shortcut: click, then press the keys. While it
 * listens the old shortcut is let go, so pressing it again records it rather
 * than starting dictation. Esc keeps the old one.
 */
export function ShortcutField({ label, description, accelerator, onChange }: ShortcutFieldProps) {
  const [recording, setRecording] = useState(false);
  const [needsModifier, setNeedsModifier] = useState(false);
  const pauseShortcut = useSystemDictationStore((state) => state.pauseShortcut);
  const mac = useMemo(() => isMacPlatform(), []);
  const labelId = useId();
  const hintId = useId();
  const m = useMessages();

  useEffect(() => {
    if (!recording) return;
    pauseShortcut(true);
    return () => pauseShortcut(false);
  }, [recording, pauseShortcut]);

  const stop = () => {
    setRecording(false);
    setNeedsModifier(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!recording) return;
    // The keys are the shortcut, not commands for the page or the popover.
    event.preventDefault();
    event.stopPropagation();
    const plain = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
    if (event.key === "Escape" && plain) {
      stop();
      return;
    }
    const pressed = acceleratorFromPress(event, mac);
    if (!pressed) return;
    if (!isDictationAccelerator(pressed)) {
      setNeedsModifier(true);
      return;
    }
    stop();
    if (pressed !== accelerator) onChange(pressed);
  };

  let hint = description;
  if (recording) hint = mac ? m.anywhere.recordHintMac : m.anywhere.recordHintOther;
  if (needsModifier) hint = mac ? m.anywhere.needsModifierMac : m.anywhere.needsModifierOther;

  return (
    <div>
      <span id={labelId} className="mb-1.5 block text-xs font-medium text-muted">
        {label}
      </span>
      <button
        type="button"
        aria-labelledby={labelId}
        aria-describedby={hintId}
        aria-pressed={recording}
        title={m.anywhere.change}
        onClick={() => (recording ? stop() : setRecording(true))}
        onBlur={stop}
        onKeyDown={onKeyDown}
        className={`flex h-9 w-full cursor-pointer items-center rounded-lg border bg-paper px-2.5 text-left text-[13px] ${
          recording ? "border-accent text-muted" : "border-line text-ink hover:border-accent"
        }`}
      >
        {recording ? m.anywhere.pressKeys : <kbd className="font-sans">{formatAccelerator(accelerator, mac)}</kbd>}
      </button>
      <p id={hintId} aria-live="polite" className="mt-1 text-xs leading-5 text-muted">
        {hint}
      </p>
    </div>
  );
}
