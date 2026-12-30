// The virtual try-on of 29 December 2026. Every number comes from the `comfyui-virtual-tryon` folder (see README.md):
// README.md and seria/metryki.csv. The counts of each result are made here from the pairs.
import type { ImageMetadata } from 'astro';

export type Result = 'PASS' | 'DETAIL' | 'FAIL';
export interface Pair {
  /** Also the file name in src/assets/tryon. */
  id: string;
  name: string;
  /** Length of the garment laid flat, from the size table. */
  flat: number;
  result: Result;
  note?: string;
}

/** Final state, after one repeat of u11, u15 and u17. */
export const pairs: Pair[] = [
  { id: 'u01', name: 'Black T-shirt', flat: 69, result: 'PASS' },
  { id: 'u02', name: 'Grey pocket T-shirt', flat: 66, result: 'PASS' },
  { id: 'u03', name: 'Navy V-neck', flat: 66, result: 'PASS', note: 'Hem was too long, cut straight' },
  { id: 'u04', name: 'Striped top', flat: 64, result: 'PASS' },
  { id: 'u05', name: 'Green sweatshirt', flat: 66, result: 'PASS' },
  { id: 'u06', name: 'Mustard sweater', flat: 66, result: 'PASS', note: 'Sleeves pushed up' },
  { id: 'u07', name: 'Cable-knit sweater', flat: 59, result: 'PASS', note: 'Sleeves pushed up' },
  { id: 'u08', name: 'Denim shirt', flat: 66, result: 'DETAIL', note: 'Open at the neck' },
  { id: 'u09', name: 'Checked shirt', flat: 71, result: 'DETAIL', note: 'Open at the neck, sleeves rolled up' },
  { id: 'u10', name: 'Linen shirt', flat: 65, result: 'PASS' },
  { id: 'u11', name: 'Pink tank top', flat: 68, result: 'PASS', note: 'After the repeat' },
  { id: 'u12', name: 'Green polo shirt', flat: 70, result: 'DETAIL', note: 'Different, open placket' },
  { id: 'u13', name: 'Lilac hoodie', flat: 59, result: 'PASS', note: 'Sleeves pushed up' },
  { id: 'u14', name: 'Rust henley', flat: 68, result: 'PASS', note: 'Sleeves pushed up' },
  { id: 'u15', name: 'Sun print T-shirt', flat: 70, result: 'FAIL', note: 'Still broken after the repeat' },
  { id: 'u16', name: 'Grey turtleneck', flat: 58, result: 'PASS', note: 'Mask failed, length checked only by eye' },
  { id: 'u17', name: 'Teal T-shirt', flat: 64, result: 'PASS', note: 'After the repeat' },
  { id: 'u18', name: 'Knitted vest', flat: 67, result: 'PASS' },
  { id: 'u19', name: 'Mountain print T-shirt', flat: 70, result: 'PASS' },
  { id: 'u20', name: 'Striped shirt', flat: 66, result: 'DETAIL', note: 'Collar open' },
];
export const count = (result: Result) => pairs.filter((p) => p.result === result).length;
/** Before the repeat. */
export const firstRun = { PASS: 13, DETAIL: 4, FAIL: 3 };
export const resultName: Record<Result, string> = { PASS: 'Pass', DETAIL: 'Detail changed', FAIL: 'Fail' };

export const drape = 0.94;
/** The scale of the 832 x 1248 picture, for the lines drawn on it: zestaw/wymiary.json and README.md. */
export const scale = { shoulder: 365, pxPerCm: 8.99 };
export const lengths = [
  { id: 'u07', name: 'Cable-knit sweater', flat: 59, body: 55.5 },
  { id: 'u19', name: 'Mountain print T-shirt', flat: 70, body: 65.8 },
];

export const cost = { first: 58.76, repeat: 10.62, perPair: 'about 3.5' };

export const fixes = [
  {
    id: 'u11',
    name: 'Pink tank top',
    fixed: true,
    wrong: 'The model drew a long dress with a pink and blue gradient. The graph then cut it to the length of a top.',
    change: 'The prompt now says: a short top, not a dress, one colour, jeans visible.',
  },
  {
    id: 'u17',
    name: 'Teal T-shirt',
    fixed: true,
    wrong: 'The model invented cut-outs on the shoulders.',
    change: 'The words "oversized" and "dropped shoulders" went out. "Shoulders covered with fabric" went in.',
  },
  {
    id: 'u15',
    name: 'Sun print T-shirt',
    fixed: false,
    wrong: 'The model tucked the T-shirt into the jeans. Stretching the hem then made a white tongue and tore the print.',
    change: 'The prompt now says: worn over the jeans, not tucked in. The model tucked it in again.',
  },
];

export const licences = [
  { name: 'Qwen-Image-Edit-2511, Lightning 4 steps', use: 'puts the garment on the model', licence: 'Apache 2.0' },
  { name: 'Qwen2.5-VL-7B, Qwen Image VAE', use: 'read the prompt, encode and decode the image', licence: 'Apache 2.0' },
  { name: 'SAM 2.1 base+', use: 'cuts out the garment', licence: 'Apache 2.0' },
  { name: 'Florence-2-base', use: 'finds the garment from one word', licence: 'MIT' },
];

const files = import.meta.glob<ImageMetadata>('../assets/tryon/*.webp', { eager: true, import: 'default' });
export const picture = (name: string) => {
  const file = files[`../assets/tryon/${name}.webp`];
  if (!file) throw new Error(`No picture ${name}.webp in src/assets/tryon`);
  return file;
};
