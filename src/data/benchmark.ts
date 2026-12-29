// The model benchmark of 29 December 2026. Every number is copied from benchmark/summary.md in the project
// work folder (see README.md). Nothing is counted here. The order is alphabetical, not a ranking.
import type { ImageMetadata } from 'astro';
import coffeeOriginal from '../assets/work/coffee-original.jpg';
import lampOriginal from '../assets/work/lamp-original.jpg';
import oilOriginal from '../assets/work/oil-original.jpg';
import pitchersOriginal from '../assets/work/pitchers-original.jpg';

export interface BenchmarkRow {
  name: string;
  /** Means of four products, as in summary.md: GPT first, then Gemini. */
  realism: [string, string];
  fidelity: [string, string];
  layout: [string, string];
  credits: string;
  licence: string;
  use: string;
}

/** The ids are also the ends of the file names in src/assets/benchmark. */
export const models: (BenchmarkRow & { id: string })[] = [
  {
    id: 'flux3',
    name: 'FLUX 3 Klein',
    realism: ['5.0', '4.25'],
    fidelity: ['4.5', '5.0'],
    layout: ['4.25', '4.0'],
    credits: '4.65 (measured once)',
    licence: 'FLUX Kommunity v1.0, below 5 million USD yearly revenue, affiliates included',
    use: 'Default for this workflow. Close to Nano Banana 3 on realism and fidelity at about a quarter of the cost, weaker on layout.',
  },
  {
    id: 'flux2',
    name: 'FLUX.2 klein 4B',
    realism: ['4.25', '4.5'],
    fidelity: ['3.5', '3.75'],
    layout: ['3.5', '3.5'],
    credits: '1.8-2.6',
    licence: 'Apache 2.0',
    use: 'Cheap drafts, or when Apache 2.0 is required. Realistic, but small text and proportions drift.',
  },
  {
    id: 'banana',
    name: 'Nano Banana 3',
    realism: ['5.0', '4.5'],
    fidelity: ['4.75', '4.75'],
    layout: ['5.0', '4.75'],
    credits: '16.8-17.9',
    licence: 'Google API terms',
    use: 'Final images where the layout must match and the budget allows. About 4 times the cost of FLUX 3, and it depends on an external API.',
  },
  {
    id: 'qwen',
    name: 'Qwen-Image-Edit-2511',
    realism: ['2.25', '2.25'],
    fidelity: ['3.75', '3.0'],
    layout: ['3.25', '3.25'],
    credits: '2.8-5.3',
    licence: 'Apache 2.0',
    use: 'In this setup (4 steps) it often looked rendered and changed the product size. More steps were not tested.',
  },
];

/** The row "MacBook, local". While it is undefined, the page says nothing about it. Fill it in only from a measurement. */
export const macbook: BenchmarkRow | undefined = undefined;

const files = import.meta.glob<ImageMetadata>('../assets/benchmark/*.jpg', { eager: true, import: 'default' });
/** `oil-flux3` is the result of a model, `oil-scene` the 3D scene that every model got. */
export const picture = (name: string) => {
  const file = files[`../assets/benchmark/${name}.jpg`];
  if (!file) throw new Error(`No picture ${name}.jpg in src/assets/benchmark`);
  return file;
};

export const sets = [
  { id: 'oil', name: 'Eucalyptus oil', original: oilOriginal },
  { id: 'coffee', name: 'Ground coffee', original: coffeeOriginal },
  { id: 'pitchers', name: 'Two pitchers', original: pitchersOriginal },
  { id: 'lamp', name: 'Brass desk lamp', original: lampOriginal },
];
