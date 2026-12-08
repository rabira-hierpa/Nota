"use client";

import { useEffect, useId, useRef } from "react";
import { Lightbulb02, MessageAlertCircle, XClose } from "@untitledui/icons";
import { AboutLink } from "@/features/notes/components/about-link";
import { UpdateStatus } from "@/features/notes/components/update-status";
import { CREDIT_GROUPS, CREDITS } from "@/features/notes/lib/credits";
import { useAboutStore } from "@/features/notes/stores/about-store";
import { useMessages } from "@/hooks/use-messages";

const ACTION_BUTTON =
  "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-paper px-3 py-1.5 text-[13px] font-medium text-ink hover:border-accent";

/**
 * About Nota: its version, who made it, feedback through GitHub issues, and
 * credit for everything it is built on, each with its licence. Opened from
 * Settings, or the menu bar (Nota, About Nota on a Mac; Help elsewhere).
 */
export function AboutDialog() {
  const open = useAboutStore((state) => state.open);
  const info = useAboutStore((state) => state.info);
  const close = useAboutStore((state) => state.close);
  const sendFeedback = useAboutStore((state) => state.sendFeedback);
  const openLicences = useAboutStore((state) => state.openLicences);
  const checkForUpdates = useAboutStore((state) => state.checkForUpdates);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const m = useMessages();
  const words = m.about;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape closes it natively; a late close event after it was opened again is stale.
      onClose={() => {
        if (!ref.current?.open) close();
      }}
      className="m-auto max-h-[min(44rem,calc(100vh-4rem))] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/30"
    >
      <div className="sticky top-0 flex items-center border-b border-line bg-surface px-5 py-3">
        <h2 id={titleId} className="flex-1 text-[15px] font-bold">
          {words.title}
        </h2>
        <button
          type="button"
          onClick={close}
          aria-label={m.common.close}
          className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"
        >
          <XClose className="size-4" />
        </button>
      </div>
      {open ? (
        <div className="space-y-6 px-5 py-5 text-[13px] leading-5">
          <section aria-label={words.title} className="space-y-2">
            <p className="text-2xl font-bold tracking-tight">Nota</p>
            {info ? <p className="text-xs text-muted">{words.version(info.version, info.system)}</p> : null}
            <p>{words.tagline}</p>
            <p className="text-muted">
              {words.madeBy} <AboutLink link="author">{words.author}</AboutLink>
              {words.fullStop} {words.openSource} <AboutLink link="mitLicense">{words.mitLicense}</AboutLink>
              {words.fullStop}
            </p>
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              <AboutLink link="website">nota.et</AboutLink>
              <AboutLink link="source">{words.source}</AboutLink>
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <button type="button" onClick={() => void checkForUpdates()} className={ACTION_BUTTON}>
                {words.checkForUpdates}
              </button>
              <UpdateStatus />
            </div>
          </section>

          <section aria-labelledby={`${titleId}-feedback`} className="space-y-2">
            <h3 id={`${titleId}-feedback`} className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {words.feedback}
            </h3>
            <p className="text-muted">{words.feedbackText}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void sendFeedback("problem")} className={ACTION_BUTTON}>
                <MessageAlertCircle className="size-4 text-muted" aria-hidden />
                {words.reportProblem}
              </button>
              <button type="button" onClick={() => void sendFeedback("idea")} className={ACTION_BUTTON}>
                <Lightbulb02 className="size-4 text-muted" aria-hidden />
                {words.suggestIdea}
              </button>
            </div>
          </section>

          <section aria-labelledby={`${titleId}-credits`} className="space-y-4">
            <h3 id={`${titleId}-credits`} className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {words.credits}
            </h3>
            {CREDIT_GROUPS.map((group) => (
              <section key={group} aria-label={words.groups[group]} className="space-y-1.5">
                <h4 className="font-semibold">{words.groups[group]}</h4>
                {group === "speech" ? <p className="text-xs text-muted">{words.speechNote}</p> : null}
                <ul className="space-y-1.5">
                  {CREDITS[group].map((credit) => (
                    <li key={credit.name}>
                      <AboutLink link={credit.link} className="font-medium">
                        {credit.name}
                      </AboutLink>{" "}
                      <span className="text-muted">
                        {words.by(credit.by)} ·{" "}
                        <AboutLink link={credit.licence.link} className="text-muted">
                          {credit.licence.name}
                        </AboutLink>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <button type="button" onClick={() => void openLicences()} className={ACTION_BUTTON}>
              {words.notice}
            </button>
          </section>

          <p className="border-t border-line pt-4 text-muted">{words.thanks}</p>
        </div>
      ) : null}
    </dialog>
  );
}
