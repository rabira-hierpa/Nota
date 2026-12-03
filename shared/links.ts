import type { LinkId } from "@shared/types/about";

/** Where Nota's source and issues live. */
export const REPOSITORY_URL = "https://github.com/rabira-hierpa/Nota";

/** Every page the app opens in the browser, by the id the renderer may name. */
export const LINK_URLS: Readonly<Record<LinkId, string>> = {
  website: "https://nota.et",
  download: "https://nota.et/#download",
  author: "https://rz-codes.com",
  source: REPOSITORY_URL,
  issues: `${REPOSITORY_URL}/issues`,
  hohe: "https://huggingface.co/snapwre/hohe-asr-amharic",
  ethioAsr: "https://huggingface.co/badrex/Ethio-ASR-multilingual-600M",
  w2vBert: "https://huggingface.co/facebook/w2v-bert-2.0",
  punctuation: "https://huggingface.co/1-800-BAD-CODE/xlm-roberta_punctuation_fullstop_truecase",
  xlmRoberta: "https://github.com/facebookresearch/fairseq/tree/main/examples/xlmr",
  buzzAsr: "https://huggingface.co/BuzzASR/amharic",
  onnxRuntime: "https://github.com/microsoft/onnxruntime",
  electron: "https://www.electronjs.org",
  nextjs: "https://nextjs.org",
  react: "https://react.dev",
  tiptap: "https://tiptap.dev",
  zustand: "https://github.com/pmndrs/zustand",
  zod: "https://zod.dev",
  reactHookForm: "https://react-hook-form.com",
  tailwind: "https://tailwindcss.com",
  untitledIcons: "https://www.untitledui.com/icons",
  googleFonts: "https://fonts.google.com",
  mitLicense: "https://opensource.org/license/mit",
  ccBy: "https://creativecommons.org/licenses/by/4.0/",
  apacheLicense: "https://www.apache.org/licenses/LICENSE-2.0",
  ofl: "https://openfontlicense.org",
};
