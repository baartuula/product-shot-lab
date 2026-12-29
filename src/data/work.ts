import type { FilmTool, Product } from './types';

import coffeeAd from '../assets/work/coffee-ad.jpg';
import coffeeOriginal from '../assets/work/coffee-original.jpg';
import coffeeRejected from '../assets/work/coffee-rejected.jpg';
import oilAd from '../assets/work/oil-ad.jpg';
import oilOriginal from '../assets/work/oil-original.jpg';
import oilRejected from '../assets/work/oil-rejected.jpg';
import coffeeFilm from '../assets/films/coffee.mp4';
import coffeePoster from '../assets/films/coffee.jpg';
import oilFilm from '../assets/films/oil.mp4';
import oilPoster from '../assets/films/oil.jpg';
import pitchersFilm from '../assets/films/pitchers.mp4';
import pitchersPoster from '../assets/films/pitchers.jpg';
import lampFilm from '../assets/films/lamp.mp4';
import lampPoster from '../assets/films/lamp.jpg';
import lampAd from '../assets/work/lamp-ad.jpg';
import lampOriginal from '../assets/work/lamp-original.jpg';
import lampRejected from '../assets/work/lamp-rejected.jpg';
import pitchersAd from '../assets/work/pitchers-ad.jpg';
import pitchersOriginal from '../assets/work/pitchers-original.jpg';
import pitchersRejected from '../assets/work/pitchers-rejected.jpg';

// Every number here comes from a report. The list of sources is in README.md.
export const products: Product[] = [
  {
    id: 'coffee',
    name: 'Ground coffee',
    ad: {
      src: coffeeAd,
      alt: 'Ad shot: a dark bag of Allegro ground coffee on a walnut table, with a stoneware mug, coffee beans and a diagonal patch of warm light on the wall.',
    },
    original: { src: coffeeOriginal, alt: 'Shop photo: the same coffee bag on a white background.' },
    rejected: [
      { src: coffeeRejected, alt: 'Coffee take that was not kept: the mug is cut off more and the shadow is wider.' },
    ],
    note: 'The shop photo was straightened first, because the base of the bag leaned by about 1.9 degrees. A script restored the lettering from the original photo.',
    film: {
      src: coffeeFilm,
      poster: coffeePoster,
      alt: 'Film: the coffee bag lands on the table, the beans jump, the camera moves in on the name, then the mug steams next to the bag.',
      madeWith:
        'The first 2.75 seconds are a 3D render from Blender. The rest is the FLUX 3 Klein photo, where Wan 2.2 added only the steam. The lettering comes from the photo and the render, not from the video model.',
    },
    job: { credits: '8.31', seconds: '30.4', reviews: 'Version 13 of this scene. One AI reviewer passed it, one failed it.' },
  },
  {
    id: 'oil',
    name: 'Eucalyptus oil',
    ad: {
      src: oilAd,
      alt: 'Ad shot: an amber bottle of eucalyptus oil on pale stone, with a eucalyptus sprig and a sage green wall.',
    },
    original: { src: oilOriginal, alt: 'Shop photo: the same bottle on a white background.' },
    rejected: [
      { src: oilRejected, alt: 'Bottle take that was not kept: a window got into the frame and the leaves are round.' },
    ],
    note: 'We reused the coffee workflow with a new photo, scene and prompt. All label text matched without a repair step.',
    film: {
      src: oilFilm,
      poster: oilPoster,
      alt: 'Film: the bottle spins onto the stone, tilts and stops, eucalyptus leaves fly up around it, then they settle on the stone.',
      madeWith: 'This film is a 3D render from Blender, not video from a generative model.',
    },
    job: { credits: '8.43', seconds: '30.9', reviews: 'One AI reviewer passed it, one failed it.' },
  },
  {
    id: 'pitchers',
    name: 'Two pitchers',
    ad: {
      src: pitchersAd,
      alt: 'Ad shot: two patterned ceramic pitchers with terracotta bases on a wooden table, with lemons and a linen cloth.',
    },
    original: { src: pitchersOriginal, alt: 'Shop photo: the same two pitchers on a white background.' },
    rejected: [
      { src: pitchersRejected, alt: 'Pitchers take that was not kept: the shadow under them looks artificial.' },
    ],
    note: 'No lettering here, so the pattern had to hold: eight rows on each pitcher. The colours came out darker than in the shop photo.',
    film: {
      src: pitchersFilm,
      poster: pitchersPoster,
      alt: 'Film: two lemons roll in and collide, one flies up in front of the pitchers, both pitchers land hard on the table, then the lemons come to rest beside them.',
      madeWith: 'This film is a 3D render from Blender, not video from a generative model.',
    },
    job: { credits: '7.58', seconds: '27.7', reviews: 'Both AI reviewers failed it. Bartosz kept it.' },
  },
  {
    id: 'lamp',
    name: 'Brass desk lamp',
    ad: {
      src: lampAd,
      alt: 'Ad shot: a brass desk lamp switched on in the evening, on a wooden table in front of a dark green wall.',
    },
    original: { src: lampOriginal, alt: 'Shop photo: the same lamp, switched off, on a white background.' },
    rejected: [
      { src: lampRejected, alt: 'Lamp take that was not kept: the base is darker and the charging symbol is distorted.' },
    ],
    note: 'The model distorted the charging symbol on the base, so a script moved it over from the shop photo. The brass came out warmer than in that photo.',
    film: {
      src: lampFilm,
      poster: lampPoster,
      alt: 'Film: the parts of the brass lamp land on the table and lock together, then the lamp lights up.',
      madeWith: 'This film is a 3D render from Blender, not video from a generative model.',
    },
    job: {
      credits: '8.81',
      seconds: '32.2',
      reviews: 'Both AI reviewers failed it. These scores predate the repair.',
    },
  },
];

/** Models used for the films. Shown in step 6 and in the licence list. */
export const videoModels: FilmTool[] = [
  { name: 'Wan 2.2 I2V', use: 'makes the steam clip', licence: 'Apache 2.0' },
];

/** The model that made the music. While it is undefined, the page says nothing about music. */
export const musicModel: FilmTool | undefined = {
  name: 'ACE-Step 1.5 XL Turbo',
  use: 'made the music',
  licence: 'MIT',
  licenceUrl: 'https://github.com/ace-step/ACE-Step-1.5/blob/main/LICENSE',
};
