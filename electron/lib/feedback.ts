import { REPOSITORY_URL } from "@shared/links";
import type { FeedbackKind } from "@shared/types/about";
import type { ModelId } from "@shared/types/engine";

const PLATFORM_NAMES: Readonly<Record<string, string>> = { darwin: "macOS", win32: "Windows", linux: "Linux" };

/** The system as a person would write it: "macOS 15.3.1 (arm64)". */
export function systemLabel(platform: string, version: string, arch: string): string {
  return `${PLATFORM_NAMES[platform] ?? platform} ${version} (${arch})`;
}

interface FeedbackDetails {
  kind: FeedbackKind;
  version: string;
  system: string;
  model?: ModelId;
}

/*
 * The issue starts with headings in English and Amharic, so either language
 * works, and ends with what helps with a report: the version, the system and
 * the speech model. Nothing from the user's notes goes in; they see all of it
 * on GitHub before sending.
 */
const TEMPLATES: Readonly<Record<FeedbackKind, { title: string; body: string }>> = {
  problem: {
    title: "Problem: ",
    body: [
      "### What happened? / ምን ሆነ?",
      "",
      "",
      "### What did you expect? / ምን ይጠብቁ ነበር?",
      "",
      "",
      "### How can we make it happen again? / እንዴት እንደገና ይከሰታል?",
      "1. ",
    ].join("\n"),
  },
  idea: {
    title: "Idea: ",
    body: [
      "### What would you like Nota to do? / Nota ምን እንዲያደርግ ይፈልጋሉ?",
      "",
      "",
      "### Why would it help you? / እንዴት ይረዳዎታል?",
      "",
    ].join("\n"),
  },
};

/** A new GitHub issue for Nota, filled in for the kind of feedback. */
export function feedbackUrl({ kind, version, system, model }: FeedbackDetails): string {
  const template = TEMPLATES[kind];
  const facts = [`Nota ${version}`, system, ...(model ? [`speech model: ${model}`] : [])].join(" · ");
  const url = new URL(`${REPOSITORY_URL}/issues/new`);
  url.searchParams.set("title", template.title);
  url.searchParams.set("body", `${template.body}\n\n---\n${facts}\n`);
  return url.toString();
}
