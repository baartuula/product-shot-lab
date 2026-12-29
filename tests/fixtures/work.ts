// Test data only: `npm run build:probne` uses it in place of src/data/work.ts.
// All four products get sample films, and two more products without a film share a row.
import type { FilmTool, Product, Workflow } from '../../src/data/types';
import { products as real, videoModels } from '../../src/data/work';
import film1 from './films/sample-1.mp4';
import poster1 from './films/sample-1.jpg';
import film2 from './films/sample-2.mp4';
import poster2 from './films/sample-2.jpg';
import workflowShot from './workflow/sample-workflow.png';
import workflowFile from './workflow/sample-workflow.json?url&no-inline';

const films: Record<string, Product['film']> = {
  coffee: { src: film1, poster: poster1, alt: 'Sample film one.', madeWith: 'Sample note one.' },
  oil: { src: film2, poster: poster2, alt: 'Sample film two.', madeWith: 'Sample note two.' },
  pitchers: { src: film1, poster: poster1, alt: 'Sample film three.', madeWith: 'Sample note three.' },
  lamp: { src: film2, poster: poster2, alt: 'Sample film four.', madeWith: 'Sample note four.' },
};

export const products: Product[] = [
  ...real.map((product) => ({ ...product, film: films[product.id] })),
  { ...real[0]!, id: 'sample-1', name: 'Sample product one', film: undefined },
  { ...real[3]!, id: 'sample-2', name: 'Sample product two', film: undefined },
];
export { videoModels };
export const musicModel: FilmTool | undefined = { name: 'Sample Music Model', use: 'makes the music', licence: 'Sample licence' };

export const workflow: Workflow | undefined = {
  shots: [{ src: workflowShot, alt: 'Test image with 32 sample boxes.' }],
  file: workflowFile,
  fileName: 'sample-workflow.json',
  note: 'Sample note about the workflow.',
};
