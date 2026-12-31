// Test data only: `npm run build:probne` uses it in place of src/data/shot-comparison.ts.
import type { ShotComparison, ShotModel } from '../../src/data/types';
import film1 from './films/sample-1.mp4';
import poster1 from './films/sample-1.jpg';
import film2 from './films/sample-2.mp4';
import poster2 from './films/sample-2.jpg';

const model = (n: number): ShotModel => ({
  id: `sample-model-${n}`,
  name: `Sample model ${n}`,
  src: n % 2 ? film1 : film2,
  poster: n % 2 ? poster1 : poster2,
  alt: `Sample clip ${n}`,
  time: `${n} min`,
  cost: `${n} sample credits`,
  scores: { pattern: n, hand: 3, water: 5, background: 4 },
  licence: 'Sample licence',
  licenceUrl: n === 1 ? 'https://example.com/licence' : undefined,
  note: 'Sample note about what went well and what did not.',
});

export const comparison: ShotComparison = {
  shot: 'Sample shot. Every model got the same photo and prompt.',
  judged: 'Sample text about the judge.',
  models: [1, 2, 3, 4].map(model),
  notes: ['Sample note.'],
};
