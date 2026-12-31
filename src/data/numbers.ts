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
 * Everything paid for the films on the page, also for music that was not used and for a pitchers film that was replaced. The Blender renders, the editing and the sound effects cost nothing.
 * The music took five jobs: 2.85 + 3.73 (4 tracks), 1.05 (2), 4.98 (7) and 4.12 (3 new takes).
 * The reports do not split that by track.
 */
export const filmCosts = [
  { credits: 23.46, what: 'the steam clip in the coffee film' },
  { credits: 6.6, what: 'an earlier pitchers film, now replaced by one that cost 0 credits' },
  { credits: 16.73, what: '16 music tracks, five of them used (one in the evening ad)' },
];

export const licences = [
  { name: 'FLUX 3 Klein', use: 'makes the image', licence: 'FLUX Kommunity v1.0, commercial use of images, below 5 million USD yearly revenue, affiliates included' },
  { name: 'Qwen3-VL 4B', use: 'reads the prompt', licence: 'Apache 2.0' },
  { name: 'FLUX.2 VAE', use: 'encodes and decodes the image', licence: 'Apache 2.0, according to its author' },
  { name: 'lightx2v LoRA for Wan 2.2', use: 'makes the steam clip in the coffee film in 4 steps', licence: 'Apache 2.0' },
  { name: 'UMT5-XXL', use: 'reads the prompts for the Wan clips', licence: 'Apache 2.0' },
  { name: 'Wan 2.1 VAE', use: 'encodes and decodes the video frames', licence: 'Apache 2.0' },
  { name: 'Wan 2.2 5B and its VAE', use: 'made the test clip on the MacBook, and the phone and the water in the evening ad', licence: 'Apache 2.0' },
  { name: 'HappyWan', use: 'made the two shots with the whole woman in the evening ad', licence: 'Alibaba Cloud terms', licenceUrl: 'https://www.alibabacloud.com/help/en/legal/latest/alibaba-cloud-international-website-product-terms-of-service-v-3-8-0' },
  { name: 'SeedVR2', use: 'enlarged shots of the evening ad', licence: 'Apache 2.0' },
  { name: 'BiRefNet', use: 'cuts out the product', licence: 'MIT' },
  { name: 'TRELLIS.2', use: 'made the 3D shape of the pitchers', licence: 'MIT' },
  { name: 'Lemon, a 3D scan from Poly Haven', use: 'the two rolling lemons in the pitchers film', licence: 'CC0', licenceUrl: 'https://polyhaven.com/a/lemon' },
  { name: 'RapidOCR, PaddleOCR', use: 'read the print', licence: 'Apache 2.0' },
  { name: 'ComfyUI, Blender', use: 'graph and 3D scenes', licence: 'GPL' },
];
