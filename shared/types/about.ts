import type { z } from "zod";
import type { feedbackKindSchema, linkIdSchema, openFeedbackInputSchema, openLinkInputSchema } from "@shared/schemas/about";

export type LinkId = z.infer<typeof linkIdSchema>;
export type OpenLinkInput = z.infer<typeof openLinkInputSchema>;
export type FeedbackKind = z.infer<typeof feedbackKindSchema>;
export type OpenFeedbackInput = z.infer<typeof openFeedbackInputSchema>;

/** What the About dialog says about this copy of Nota. */
export interface AppInfo {
  version: string;
  /** The system it runs on, as a person would write it: "macOS 15.3 (arm64)". */
  system: string;
}

/** What a check for updates found. */
export type UpdateCheck = { kind: "available"; version: string } | { kind: "latest" };
