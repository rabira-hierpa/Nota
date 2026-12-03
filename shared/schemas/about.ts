import { z } from "zod";
import { modelIdSchema } from "@shared/schemas/engine";

/**
 * The web pages the About dialog can open. The renderer names one; main looks
 * its address up in LINK_URLS (`shared/links.ts`) and opens it in the browser,
 * so no address ever comes from the renderer.
 */
export const linkIdSchema = z.enum([
  "website",
  "download",
  "author",
  "source",
  "issues",
  "hohe",
  "ethioAsr",
  "w2vBert",
  "punctuation",
  "xlmRoberta",
  "buzzAsr",
  "onnxRuntime",
  "electron",
  "nextjs",
  "react",
  "tiptap",
  "zustand",
  "zod",
  "reactHookForm",
  "tailwind",
  "untitledIcons",
  "googleFonts",
  "mitLicense",
  "ccBy",
  "apacheLicense",
  "ofl",
]);

export const openLinkInputSchema = z.object({ link: linkIdSchema }).strict();

/** A bug report, or an idea for Nota. */
export const feedbackKindSchema = z.enum(["problem", "idea"]);

export const openFeedbackInputSchema = z
  .object({
    kind: feedbackKindSchema,
    /** The speech model in use, which helps with a report about speech. */
    model: modelIdSchema.optional(),
  })
  .strict();
