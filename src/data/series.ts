// The batch series of 29 December 2026. Every number and reason comes from the `seria` folder (see README.md):
// runs/series-1/report.csv, runs/series-1/look.json, runs/series-1-repair/README.md and README.md. The sums are counted here.
import type { ImageMetadata } from 'astro';

export interface SeriesProduct {
  /** Also the start of the file names in src/assets/series. */
  id: string;
  name: string;
  verdict: 'passed' | 'needs review' | 'rejected';
  /** Straight from the automation, and after the second step. Judged by the AI assistant, not by the checker. */
  usable: boolean;
  usableAfter: boolean;
  credits: number;
  /** The third picture. Without it the product has only two. */
  second?: { label: 'After repair' | 'Second shot'; credits: number };
  /** What the two enlarged details show. */
  detail?: string;
  /** Small, nearly square details stand side by side, long ones one above the other. */
  detailShape?: 'square' | 'strip';
  reason: string;
}

export const command = 'python run_series.py --limit 70 --run runs/<name>';

/** In the order of report.csv. */
export const series: SeriesProduct[] = [
  {
    id: 'tea-box',
    name: 'Tea box',
    verdict: 'passed',
    usable: true,
    usableAfter: true,
    credits: 5.19,
    reason: 'All the print is right. Shape and colour match the shop photo.',
  },
  {
    id: 'laundry-detergent',
    name: 'Laundry detergent',
    verdict: 'needs review',
    usable: false,
    usableAfter: true,
    credits: 4.68,
    second: { label: 'After repair', credits: 0 },
    detail: 'the caution text on the label',
    detailShape: 'strip',
    reason: 'The model garbled the small caution text. The repair put back the print from the shop photo.',
  },
  {
    id: 'hand-soap',
    name: 'Hand soap',
    verdict: 'needs review',
    usable: false,
    usableAfter: true,
    credits: 4.15,
    second: { label: 'After repair', credits: 0 },
    detail: 'the round seal on the label',
    detailShape: 'square',
    reason:
      'The small logo line and the round seal were garbled. The checker did not mention the seal, so it was marked by hand for the repair. The small pictograms are still slightly simplified.',
  },
  {
    id: 'planter',
    name: 'Planter',
    verdict: 'passed',
    usable: false,
    usableAfter: false,
    credits: 4.21,
    second: { label: 'Second shot', credits: 4.13 },
    detail: 'the white glaze',
    detailShape: 'strip',
    reason:
      'The smooth glaze got blotches. The checker missed them, because it does not compare surface texture. In the second shot they are weaker but still there, and the checker passed it again.',
  },
  {
    id: 'dutch-oven',
    name: 'Dutch oven',
    verdict: 'rejected',
    usable: false,
    usableAfter: true,
    credits: 4.91,
    second: { label: 'After repair', credits: 0 },
    detail: 'the logo on the knob',
    detailShape: 'strip',
    reason: 'The logo on the knob was garbled. The repair put back the logo from the shop photo.',
  },
  {
    id: 'vase',
    name: 'Vase',
    verdict: 'passed',
    usable: true,
    usableAfter: true,
    credits: 4.21,
    reason: 'Shape, colour bands and speckles match. Faint streaks in the glaze are a little stronger than in the shop photo.',
  },
];

const sum = (all: number[]) => all.reduce((n, c) => n + c, 0);
export const seriesCredits = sum(series.map((p) => p.credits));
export const secondShotCredits = sum(series.map((p) => p.second?.credits ?? 0));
export const seriesTotal = seriesCredits + secondShotCredits;
export const usableStraight = series.filter((p) => p.usable).length;
export const usableAfterRepair = series.filter((p) => p.usableAfter).length;

/** Wall time of one job, from the shortest to the longest. */
export const jobSeconds = '20 to 39';

/** The checker on edited shop photos of these six products: README.md, "What the checker can and cannot do". */
export const checker = { bad: 62, badPassed: 3, good: 36, goodRejected: 0, goodToReview: 16 };

const files = import.meta.glob<ImageMetadata>('../assets/series/*.webp', { eager: true, import: 'default' });
/** `vase-shop`, `vase-first`, and for the third picture `planter-second`. `-zoom` at the end is the enlarged detail. */
export const picture = (name: string) => {
  const file = files[`../assets/series/${name}.webp`];
  if (!file) throw new Error(`No picture ${name}.webp in src/assets/series`);
  return file;
};
