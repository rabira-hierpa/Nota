"use client";

import { AboutLink } from "@/features/notes/components/about-link";
import type { UpdateState } from "@/features/notes/stores/about-store";
import { useAboutStore } from "@/features/notes/stores/about-store";
import { useMessages } from "@/hooks/use-messages";
import type { Messages } from "@/lib/i18n/en";

function statusText(update: UpdateState, m: Messages): string {
  switch (update.kind) {
    case "idle":
      return "";
    case "checking":
      return m.about.checkingForUpdates;
    case "available":
      return m.about.updateAvailable(update.version);
    case "latest":
      return m.about.upToDate;
    case "error":
      return m.translate(update.message);
  }
}

/** The outcome of a check for updates, announced to screen readers as it changes. */
export function UpdateStatus() {
  const update = useAboutStore((state) => state.update);
  const m = useMessages();
  const text = statusText(update, m);

  return (
    <>
      <span role="status" className="text-muted">
        {text}
      </span>
      {update.kind === "available" ? <AboutLink link="download">{m.about.downloadUpdate}</AboutLink> : null}
    </>
  );
}
