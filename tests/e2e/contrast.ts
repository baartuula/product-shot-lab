import type { Page } from '@playwright/test';
import sharp from 'sharp';

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const INK: Rgb = [31, 23, 18];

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
 * Compares the top of the page with and without its text.
 * `lowest` is the worst contrast under any solid pixel of a letter, `letters` is how many there are.
 * `onEdge` tells which pixels to leave out, because both colours meet there.
 */
export async function compare(withText: Buffer, without: Buffer, onEdge: (x: number, y: number) => boolean) {
  const read = (png: Buffer) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [a, b] = await Promise.all([read(withText), read(without)]);
  let lowest = Infinity;
  let letters = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    const text: Rgb = [a.data[i]!, a.data[i + 1]!, a.data[i + 2]!];
    const back: Rgb = [b.data[i]!, b.data[i + 1]!, b.data[i + 2]!];
    if (near(text, back, 6)) continue;
    const tone = [WHITE, INK].find((t) => near(text, t, 30));
    const pixel = i / 3;
    if (!tone || onEdge(pixel % a.info.width, Math.floor(pixel / a.info.width))) continue;
    letters += 1;
    lowest = Math.min(lowest, ratio(tone, back));
  }
  return { lowest, letters };
}

/** Contrast of the whole header line, with the edge at `h` and `k`. */
export async function headerContrast(page: Page, { h, k }: Edge) {
  const stage = (await page.locator('.stage').boundingBox())!;
  const clip = { x: 0, y: 0, width: page.viewportSize()!.width, height: 60 };
  const withText = await page.screenshot({ clip });
  const without = await page.screenshot({ clip, style: '.bar, .bar .logo, .bar-copy > * { opacity: 0 !important; }' });
  const scale = (await sharp(withText).metadata()).width! / clip.width;
  return compare(withText, without, (px, py) => {
    const edge = stage.x + (stage.width * (h + (254.5 - (280 * py) / scale / stage.height) * k)) / 1440;
    return Math.abs(px / scale - edge) < 3;
  });
}
