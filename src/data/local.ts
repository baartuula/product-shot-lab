// The same four photos and one film clip made in the cloud and on a MacBook. A new measurement changes only this file.
// Sources are listed in README.md. Nothing is counted here.
import type { ImageMetadata } from 'astro';
import steamCloud from '../assets/local/steam-cloud.mp4';
import steamMac from '../assets/local/steam-mac.mp4';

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
export const measured =
  'The cloud time and cost were measured on the eucalyptus oil. They are not a mean of the four products. The MacBook time is a first measurement.';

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

export interface Clip {
  src: string;
  /** The picture `<poster>.webp` in src/assets/local: the frame at about 4.8 s, the same moment on both sides. */
  poster: string;
  time: string;
  cost: string;
  model: string;
  size: string;
  shows: string;
}

/** One clip per side, from the same photo, prompt and seed. The models differ. */
export const clips: { cloud: Clip; mac: Clip } = {
  cloud: {
    src: steamCloud,
    poster: 'steam-cloud',
    time: '85.9 s of GPU time',
    cost: '23.46 credits',
    model: 'Wan 2.2 14B, 4 steps',
    size: '640x640, about 5 s',
    shows: 'clear steam rises from the mug next to the bag of coffee',
  },
  mac: {
    src: steamMac,
    poster: 'steam-mac',
    time: '21 min 13 s',
    cost: '0 credits',
    model: 'Wan 2.2 5B, 20 steps',
    size: '704x704, about 5 s',
    shows: 'the same mug and bag of coffee, with almost no steam',
  },
};

/** How the clips were made and measured. Change it together with the numbers above. */
export const clipNotes = [
  'These are two different models, not only different hardware. Both got the same photo, prompt and seed.',
  'With this prompt I made one full clip on the MacBook. A download was running in the background at the time.',
];
