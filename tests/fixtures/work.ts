// Test data only: `npm run build:probne` uses it in place of src/data/work.ts.
// The coffee and the bottle get sample films, the lamp has none, and there is a fifth product.
import type { FilmTool, Product } from '../../src/data/types';
import { products as real, videoModels } from '../../src/data/work';
import film1 from './films/sample-1.webm';
import poster1 from './films/sample-1.jpg';
import film2 from './films/sample-2.webm';
import poster2 from './films/sample-2.jpg';

const films: Record<string, Product['film']> = {
  coffee: { src: film1, poster: poster1, alt: 'Sample film one.', madeWith: 'Sample note one.' },
  oil: { src: film2, poster: poster2, alt: 'Sample film two.', madeWith: 'Sample note two.' },
};

export const products: Product[] = [
  ...real.map((product) => ({ ...product, film: films[product.id] })),
  { ...real[0]!, id: 'sample', name: 'Sample product', film: undefined },
];
export { videoModels };
export const musicModel: FilmTool | undefined = { name: 'Sample Music Model', use: 'makes the music', licence: 'Sample licence' };
