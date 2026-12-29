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

/** Everything before version 6, coffee and a vase together. */
export const sharedEarlierCredits = 82.9;

/**
 * Everything paid for the films, also for a film that is no longer on the page. The Blender renders cost nothing.
 * The music came from two jobs (2.85 + 3.73), and the reports do not split that by track.
 */
export const filmCosts = [
  { credits: 23.46, what: 'the steam clip in the coffee film' },
  { credits: 6.58, what: 'four music tracks (one was for a film that is no longer here)' },
];

export const licences = [
  { name: 'FLUX 3 Klein', use: 'makes the image', licence: 'FLUX Kommunity v1.0, commercial use of images, below 5 million USD yearly revenue, affiliates included' },
  { name: 'Qwen3-VL 4B', use: 'reads the prompt', licence: 'Apache 2.0' },
  { name: 'FLUX.2 VAE', use: 'encodes and decodes the image', licence: 'Apache 2.0, according to its author' },
  { name: 'lightx2v LoRA for Wan 2.2', use: 'makes the steam clip in 4 steps', licence: 'Apache 2.0' },
  { name: 'UMT5-XXL', use: 'reads the prompt for the steam clip', licence: 'Apache 2.0' },
  { name: 'Wan 2.1 VAE', use: 'encodes and decodes the video frames', licence: 'Apache 2.0' },
  { name: 'BiRefNet', use: 'cuts out the product', licence: 'MIT' },
  { name: 'TRELLIS.2', use: 'made the 3D shape of the pitchers', licence: 'MIT' },
  { name: 'RapidOCR, PaddleOCR', use: 'read the print', licence: 'Apache 2.0' },
  { name: 'ComfyUI, Blender', use: 'graph and 3D scenes', licence: 'GPL' },
];
