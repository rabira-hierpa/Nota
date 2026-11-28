import type { Metadata } from "next";
import { DictationPill } from "@/features/notes/components/dictation-pill";

export const metadata: Metadata = {
  title: "Nota dictation",
};

/** The floating pill that listens while dictating into another app. Main opens it in a window of its own. */
export default function DictationPage() {
  return <DictationPill />;
}
