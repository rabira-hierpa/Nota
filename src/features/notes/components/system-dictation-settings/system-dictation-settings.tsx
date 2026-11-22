"use client";

import { useEffect, useId } from "react";
import { DictationNotices } from "@/features/notes/components/dictation-notices";
import { HoldKeySelect } from "@/features/notes/components/hold-key-select";
import { ShortcutField } from "@/features/notes/components/shortcut-field";
import { useSystemDictationStore } from "@/features/notes/stores/system-dictation-store";
import { useMessages } from "@/hooks/use-messages";

const CHECKBOX_ROW = "flex cursor-pointer items-start gap-2 text-[13px] leading-5 text-ink";
const CHECKBOX = "mt-0.5 size-4 shrink-0 cursor-pointer accent-accent";

/**
 * Dictating into any app: on or off, the key to hold (macOS) and the
 * hands-free shortcut, whether to keep each dictation as a voice note, and
 * what it still needs. Checked again whenever the window comes back, since
 * the user may have just changed something in System Settings.
 */
export function SystemDictationSettings() {
  const status = useSystemDictationStore((state) => state.status);
  const error = useSystemDictationStore((state) => state.error);
  const load = useSystemDictationStore((state) => state.load);
  const update = useSystemDictationStore((state) => state.update);
  const titleId = useId();
  const m = useMessages();

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  if (!status) return null;
  const { settings } = status;
  const canHold = status.hold !== "unavailable";

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="mb-1.5 text-xs font-medium text-muted">
        {m.anywhere.title}
      </h2>
      <label className={CHECKBOX_ROW}>
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(event) => void update({ enabled: event.target.checked })}
          className={CHECKBOX}
        />
        {m.anywhere.enable}
      </label>
      <p className="mt-1 text-xs leading-5 text-muted">{m.anywhere.description}</p>
      {settings.enabled ? (
        <div className="mt-2.5 space-y-2.5">
          {canHold ? <HoldKeySelect value={settings.holdKey} onChange={(holdKey) => void update({ holdKey })} /> : null}
          <ShortcutField
            label={canHold ? m.anywhere.handsFree : m.anywhere.shortcut}
            description={m.anywhere.toggleHint}
            accelerator={settings.accelerator}
            onChange={(accelerator) => void update({ accelerator })}
          />
          <label className={CHECKBOX_ROW}>
            <input
              type="checkbox"
              checked={settings.keepAsNotes}
              onChange={(event) => void update({ keepAsNotes: event.target.checked })}
              className={CHECKBOX}
            />
            {m.anywhere.keepNotes}
          </label>
          <DictationNotices status={status} />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs leading-5 text-record">
          {m.translate(error)}
        </p>
      ) : null}
    </section>
  );
}
