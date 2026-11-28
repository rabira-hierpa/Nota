"use client";

import { useSystemDictationStore } from "@/features/notes/stores/system-dictation-store";
import { useMessages } from "@/hooks/use-messages";
import type { SystemDictationStatus } from "@shared/types/system-dictation";

interface DictationNoticesProps {
  status: SystemDictationStatus;
}

const NOTICE = "rounded-lg bg-warn-soft p-2.5 text-xs leading-5 text-warn-ink";
const NOTICE_ACTION = "mt-1.5 cursor-pointer font-semibold underline underline-offset-2";

/**
 * What dictating into other apps still needs: macOS to leave the 🌐 fn key
 * alone, Accessibility access (to notice the held key, and to paste), or a
 * Linux tool to paste with.
 */
export function DictationNotices({ status }: DictationNoticesProps) {
  const requestPermission = useSystemDictationStore((state) => state.requestPermission);
  const openKeyboardSettings = useSystemDictationStore((state) => state.openKeyboardSettings);
  const m = useMessages();

  const holdKey = status.hold === "unavailable" ? null : status.settings.holdKey;
  const holdBlocked = holdKey !== null && status.hold === "needsPermission";
  const needsPermission = holdBlocked || status.paste === "needsPermission";

  return (
    <>
      {holdKey === "Fn" && status.fnKeyTaken ? (
        <div className={NOTICE}>
          <p>{m.anywhere.fnTaken}</p>
          <button type="button" onClick={() => void openKeyboardSettings()} className={NOTICE_ACTION}>
            {m.anywhere.openKeyboard}
          </button>
        </div>
      ) : null}
      {needsPermission ? (
        <div className={NOTICE}>
          <p>{holdBlocked ? m.anywhere.holdNeedsPermission : m.anywhere.needsPermission}</p>
          <button type="button" onClick={() => void requestPermission()} className={NOTICE_ACTION}>
            {m.anywhere.openPermission}
          </button>
        </div>
      ) : null}
      {status.paste === "needsTool" ? <p className={NOTICE}>{m.anywhere.needsTool}</p> : null}
    </>
  );
}
