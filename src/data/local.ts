// The same four photos made in the cloud and on a MacBook. A new measurement changes only this file.
// Sources are listed in README.md. Nothing is counted here.
import type { ImageMetadata } from 'astro';

export interface Route {
  name: string;
  time: string;
  cost: string;
  runsOn: string;
  /** Which version of the FLUX 3 Klein file it used. */
  model: string;
}

/** Measured on the eucalyptus oil only, not a mean of the four products. */
export const cloud: Route = {
  name: 'Cloud',
  time: 'about 15 s of GPU time',
  cost: 'about 4 credits',
  runsOn: 'Comfy Cloud',
  model: 'int8',
};

export const mac: Route = {
  name: 'MacBook',
  time: 'about 12-13 minutes',
  cost: '0 credits',
  runsOn: 'MacBook Pro M3 Max, 48 GB',
  model: 'bf16',
};

/** What the times and costs come from. Change it together with the numbers above. */
export const measured = {
  cloud: 'The cloud time and cost were measured on the eucalyptus oil. They are not a mean of the four products.',
  mac: 'The MacBook time is a first measurement. A clean one will follow.',
};

/** A film made on the MacBook. While it is undefined, the page says nothing about it. `note` says how it was made. */
export const macFilm: { src: string; poster: ImageMetadata; alt: string; note: string } | undefined = undefined;

const files = import.meta.glob<ImageMetadata>('../assets/local/*.webp', { eager: true, import: 'default' });
/** `lamp-cloud` and `lamp-mac`: raw results, prepared in the same way. */
export const picture = (name: string) => {
  const file = files[`../assets/local/${name}.webp`];
  if (!file) throw new Error(`No picture ${name}.webp in src/assets/local`);
  return file;
};

export const pairs = [
  { id: 'coffee', name: 'Ground coffee', shows: 'a bag of ground coffee on a dark wooden table, with a mug and coffee beans' },
  { id: 'oil', name: 'Eucalyptus oil', shows: 'an amber bottle of eucalyptus oil on pale stone, with eucalyptus leaves' },
  { id: 'pitchers', name: 'Two pitchers', shows: 'two patterned pitchers on a wooden table, with lemons and a cloth' },
  { id: 'lamp', name: 'Brass desk lamp', shows: 'a brass desk lamp on a wooden table in front of a dark green wall' },
];
