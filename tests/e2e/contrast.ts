import type { Page } from '@playwright/test';
import sharp from 'sharp';

type Rgb = [number, number, number];
/** A colour that no photo has. It marks where the letters are. */
export const MARK: Rgb = [255, 0, 255];

const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const light = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const ratio = (a: Rgb, b: Rgb) => {
  const [dark, bright] = [light(a), light(b)].sort((x, y) => x - y) as [number, number];
  return (bright + 0.05) / (dark + 0.05);
};
const near = (a: Rgb, b: Rgb, limit: number) => a.every((v, i) => Math.abs(v - b[i]!) <= limit);

export interface Edge {
  h: number;
  k: number;
}

/**
 * The worst contrast under the letters, and how many pixels the letters have.
 * `marked` is the same picture with the letters in MARK. It says which pixels a letter covers
 * completely, whatever its real colour is. The soft pixels around a letter are left out: they are
 * a mix of the letter and the background.
 * `onEdge` tells which pixels to leave out, because both photos meet there.
 */
export async function compare(withText: Buffer, without: Buffer, marked: Buffer, onEdge: (x: number, y: number) => boolean = () => false) {
  const read = (png: Buffer) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [a, b, c] = await Promise.all([withText, without, marked].map(read));
  const at = (image: typeof a, i: number): Rgb => [image!.data[i]!, image!.data[i + 1]!, image!.data[i + 2]!];
  const { width } = a!.info;
  let lowest = Infinity;
  let letters = 0;
  for (let i = 0; i < a!.data.length; i += 3) {
    const pixel = i / 3;
    if (!near(at(c, i), MARK, 8) || onEdge(pixel % width, Math.floor(pixel / width))) continue;
    letters += 1;
    lowest = Math.min(lowest, ratio(at(a, i), at(b, i)));
  }
  return { lowest, letters };
}

/** Contrast of the whole header line, with the edge at `h` and `k`. */
export async function headerContrast(page: Page, { h, k }: Edge) {
  const stage = (await page.locator('.stage').boundingBox())!;
  const clip = { x: 0, y: 0, width: page.viewportSize()!.width, height: 60 };
  const withText = await page.screenshot({ clip });
  const without = await page.screenshot({ clip, style: '.bar, .bar-copy > * { opacity: 0 !important; }' });
  const marked = await page.screenshot({ clip, style: `.bar-copy > *, .nav-wide a { color: rgb(${MARK}) !important; }` });
  const scale = (await sharp(withText).metadata()).width! / clip.width;
  return compare(withText, without, marked, (px, py) => {
    const edge = stage.x + (stage.width * (h + (254.5 - (280 * py) / scale / stage.height) * k)) / 1440;
    return Math.abs(px / scale - edge) < 3;
  });
}
