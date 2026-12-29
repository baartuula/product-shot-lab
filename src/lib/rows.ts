import type { Product } from '../data/types';

export type Row = { kind: 'film' | 'pair' | 'solo'; items: Product[]; flip: boolean; tall: boolean };

/** Height of the shop photo, as a share of the height of the ad shot. */
export const ORIGINAL = 0.38;
export const ratio = (img: { width: number; height: number }) => img.width / img.height;

/** Width of a product when its ad shot is 1 unit high. */
export const span = (p: Product) =>
  ratio(p.ad.src) + ORIGINAL * ratio(p.original.src) + (p.film ? 1 : 0);

/**
 * A product with a film gets a row of its own. Products without one share a row
 * in pairs, and a single one left over gets the wide layout. The order never changes.
 */
export function toRows(products: Product[]): Row[] {
  const rows: Omit<Row, 'flip' | 'tall'>[] = [];
  let waiting: Product[] = [];
  const flush = () => {
    if (waiting.length) rows.push({ kind: waiting.length === 2 ? 'pair' : 'solo', items: waiting });
    waiting = [];
  };
  for (const product of products) {
    if (product.film) {
      flush();
      rows.push({ kind: 'film', items: [product] });
    } else {
      waiting.push(product);
      if (waiting.length === 2) flush();
    }
  }
  flush();
  // Wide rows take turns: photo on the left, then photo on the right.
  let wide = 0;
  return rows.map((row) => ({
    ...row,
    flip: row.kind !== 'pair' && wide++ % 2 === 1,
    // An upright photo leaves room for text beside it.
    tall: row.kind === 'film' && ratio(row.items[0]!.ad.src) < 0.8,
  }));
}

const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export const inWords = (n: number) => WORDS[n] ?? String(n);
