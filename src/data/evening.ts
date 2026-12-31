// The ad "An evening at home". Every number and name comes from the reports listed in README.md.
import type { ImageMetadata } from 'astro';
import guideFilm from '../assets/evening/guide-and-result.mp4';
import guidePoster from '../assets/evening/guide-and-result.webp';

const films = import.meta.glob<string>('../assets/evening/evening-*.mp4', { eager: true, import: 'default', query: '?url' });
const titles = import.meta.glob<ImageMetadata>('../assets/evening/title-*.webp', { eager: true, import: 'default' });

/** The value is part of the file name: `evening-9x16-sv.mp4` and `title-9x16-sv.webp`. */
export const formats = [
  { value: '16x9', name: '16:9' },
  { value: '1x1', name: '1:1', narrow: true },
  { value: '9x16', name: '9:16' },
];
/** The words on the screen are part of the picture, so every language is a file of its own. */
export const languages = [
  { value: 'en', name: 'English' },
  { value: 'sv', name: 'Svenska' },
];

export const versions = formats.flatMap((format) =>
  languages.map((language) => {
    const id = `${format.value}-${language.value}`;
    const src = films[`../assets/evening/evening-${id}.mp4`];
    const poster = titles[`../assets/evening/title-${id}.webp`];
    if (!src || !poster) throw new Error(`No film or title frame ${id} in src/assets/evening`);
    return { id, src, poster, name: `${format.name}, ${language.name}` };
  }),
);

/** The text version of the ad. Times come from the frame counts of the cut, 24 frames per second. */
export const shots = [
  { time: '0-3.5 s', shows: 'A woman comes into a dark room with a coat over her arm, hangs it on a chair and walks to the sideboard.', en: 'Home at last.', sv: 'Äntligen hemma.' },
  { time: '3.5-4.3 s', shows: 'Close-up: the brass lamp lights up.' },
  { time: '4.3-6 s', shows: 'She looks at her phone and lowers it to the charging pad in the base of the lamp.', en: 'Put the day down.', sv: 'Lägg ifrån dig dagen.' },
  { time: '6-8 s', shows: 'She taps the phone. The screen lights up and shows that it is charging.' },
  { time: '8-10.7 s', shows: 'She pours water from the small patterned pitcher and the glass fills up.', en: 'Take your time.', sv: 'Ta det lugnt.' },
  { time: '10.7-12.9 s', shows: 'The lamp, the phone, the glass and both pitchers stand on the sideboard in warm light.', en: 'Switch on the evening.', sv: 'Tänd kvällen.' },
];

/** Comfy Cloud credits, from koszty-reklamy.md. */
export const costs = [
  { what: 'Runs used in the ad', credits: '411.54' },
  { what: 'Three rejected takes of the shots with the woman', credits: '422.42' },
  { what: 'Phone and water, Wan 2.2 5B on the MacBook', credits: '0' },
  { what: 'Together, about 4 USD', credits: '833.96' },
];

export const guide = { src: guideFilm, poster: guidePoster };
