import type { LinkId } from "@shared/types/about";

export type CreditGroup = "speech" | "app" | "fonts";

/** The licences the credits name, each with the page that holds its text. */
const LICENCES = {
  ccBy: { name: "CC BY 4.0", link: "ccBy" },
  mit: { name: "MIT", link: "mitLicense" },
  apache: { name: "Apache 2.0", link: "apacheLicense" },
  ofl: { name: "SIL OFL 1.1", link: "ofl" },
} as const satisfies Record<string, { name: string; link: LinkId }>;

export interface Credit {
  name: string;
  /** Who made it, as they credit themselves. */
  by: string;
  link: LinkId;
  licence: { name: string; link: LinkId };
}

/**
 * Everything Nota is built on that deserves a name in the About dialog, with
 * the licence each one comes under. The speech models' lines follow their
 * notice (models/NOTICE), which CC BY asks for; names are not translated.
 */
export const CREDITS: Readonly<Record<CreditGroup, readonly Credit[]>> = {
  speech: [
    { name: "Hohe ASR Amharic", by: "Chapi and the Dataset.ET contributors (Snapwre)", link: "hohe", licence: LICENCES.ccBy },
    {
      name: "Ethio-ASR multilingual 600M",
      by: "the Ethio-ASR Team (Abdullah, Azime, Tonja et al.)",
      link: "ethioAsr",
      licence: LICENCES.ccBy,
    },
    { name: "w2v-BERT 2.0", by: "Meta", link: "w2vBert", licence: LICENCES.mit },
    { name: "xlm-roberta_punctuation_fullstop_truecase", by: "1-800-BAD-CODE", link: "punctuation", licence: LICENCES.apache },
    { name: "XLM-RoBERTa", by: "Facebook AI", link: "xlmRoberta", licence: LICENCES.mit },
    { name: "BuzzASR Amharic", by: "BuzzASR", link: "buzzAsr", licence: LICENCES.mit },
    { name: "ONNX Runtime", by: "Microsoft", link: "onnxRuntime", licence: LICENCES.mit },
  ],
  app: [
    { name: "Electron", by: "the OpenJS Foundation and Electron contributors", link: "electron", licence: LICENCES.mit },
    { name: "Next.js", by: "Vercel", link: "nextjs", licence: LICENCES.mit },
    { name: "React", by: "Meta", link: "react", licence: LICENCES.mit },
    { name: "Tiptap", by: "überdosis", link: "tiptap", licence: LICENCES.mit },
    { name: "Zustand", by: "Poimandres", link: "zustand", licence: LICENCES.mit },
    { name: "Zod", by: "Colin McDonnell", link: "zod", licence: LICENCES.mit },
    { name: "React Hook Form", by: "Bill Luo", link: "reactHookForm", licence: LICENCES.mit },
    { name: "Tailwind CSS", by: "Tailwind Labs", link: "tailwind", licence: LICENCES.mit },
  ],
  fonts: [
    {
      name: "Noto Sans Ethiopic, Noto Serif Ethiopic",
      by: "the Noto Project Authors (Google)",
      link: "googleFonts",
      licence: LICENCES.ofl,
    },
    { name: "Abyssinica SIL", by: "SIL International", link: "googleFonts", licence: LICENCES.ofl },
    { name: "Plus Jakarta Sans", by: "Tokotype", link: "googleFonts", licence: LICENCES.ofl },
    {
      name: "Inter, Roboto, Open Sans, Lato, Montserrat, Poppins, Lora, Merriweather, Playfair Display, Source Serif 4, JetBrains Mono",
      by: "their designers, through Google Fonts",
      link: "googleFonts",
      licence: LICENCES.ofl,
    },
    { name: "Untitled UI Icons", by: "Untitled UI", link: "untitledIcons", licence: LICENCES.mit },
  ],
};

export const CREDIT_GROUPS: readonly CreditGroup[] = ["speech", "app", "fonts"];
