"use client";

import { useId } from "react";
import { useMessages } from "@/hooks/use-messages";
import { holdKeySchema } from "@shared/schemas/system-dictation";
import type { HoldKey } from "@shared/types/system-dictation";

interface HoldKeySelectProps {
  value: HoldKey | null;
  onChange: (key: HoldKey | null) => void;
}

/** The select's value for "no key": not one of the keys. */
const OFF = "off";

/** Which key dictates while held (macOS): fn, a modifier on the right of the keyboard, or none. */
export function HoldKeySelect({ value, onChange }: HoldKeySelectProps) {
  const selectId = useId();
  const hintId = useId();
  const m = useMessages();

  return (
    <div>
      <label htmlFor={selectId} className="mb-1.5 block text-xs font-medium text-muted">
        {m.anywhere.holdKey}
      </label>
      <select
        id={selectId}
        value={value ?? OFF}
        aria-describedby={hintId}
        onChange={(event) => {
          const parsed = holdKeySchema.safeParse(event.target.value);
          onChange(parsed.success ? parsed.data : null);
        }}
        className="h-9 w-full cursor-pointer truncate rounded-lg border border-line bg-paper px-2.5 text-[13px] text-ink"
      >
        {holdKeySchema.options.map((key) => (
          <option key={key} value={key}>
            {m.anywhere.holdKeys[key]}
          </option>
        ))}
        <option value={OFF}>{m.anywhere.holdOff}</option>
      </select>
      <p id={hintId} className="mt-1 text-xs leading-5 text-muted">
        {m.anywhere.holdHint}
      </p>
    </div>
  );
}
