// Coffee, versions 6 to 13: every billed job from the reports in proba/v6 - proba/v13.
// Versions 7 and 12 used no credits.
export const coffeeVersions = [
  { version: 6, images: 7, credits: 20.84 },
  { version: 8, images: 3, credits: 4.1 },
  { version: 9, images: 3, credits: 13.04 },
  { version: 10, images: 2, credits: 5.86 },
  { version: 11, images: 2, credits: 7.47 },
  { version: 13, images: 2, credits: 8.31 },
];

/** Before version 6: old methods (61.13) and a model comparison (21.77), coffee and a vase together. */
export const sharedEarlierCredits = 82.9;

/** Four tracks, one for each product, from two jobs (2.85 + 3.73). */
export const music = { tracks: 4, credits: 6.58 };

/** The only paid clip in the coffee film. The Blender renders cost nothing. */
export const steamClipCredits = 23.46;

export const licences = [
  { name: 'FLUX 3 Klein', use: 'makes the image', licence: 'FLUX Kommunity v1.0, commercial use below 5 million USD yearly revenue' },
  { name: 'Qwen3-VL 4B', use: 'reads the prompt', licence: 'Apache 2.0' },
  { name: 'FLUX.2 VAE', use: 'encodes and decodes the image', licence: 'Apache 2.0, according to its author' },
  { name: 'BiRefNet', use: 'cuts out the product', licence: 'MIT' },
  { name: 'TRELLIS.2', use: 'made the 3D shape of the pitchers', licence: 'MIT' },
  { name: 'RapidOCR, PaddleOCR', use: 'read the print', licence: 'Apache 2.0' },
  { name: 'ComfyUI, Blender', use: 'graph and 3D scenes', licence: 'GPL' },
];
