import type { ImageMetadata } from 'astro';

export interface Shot {
  src: ImageMetadata;
  alt: string;
}

export interface Film {
  /** 1:1, 5-9 s, with music. Import the .mp4 file at the top of work.ts. */
  src: string;
  /** Last frame of the film, 1:1. Without motion or JavaScript it is all people see, so it shows the finished product. */
  poster: ImageMetadata;
  /** What the film shows, for screen readers. */
  alt: string;
  /** How the picture was made, as a full sentence. Shown under the film. */
  madeWith: string;
}

export interface Product {
  id: string;
  name: string;
  /** The ad shot that was kept. */
  ad: Shot;
  original: Shot;
  /** The other takes from the same job. */
  rejected: Shot[];
  /** Leave it out until the film exists. The layout does not need it. */
  film?: Film;
  /** Text under the photo in Work. */
  note: string;
  /** Last finished job for this product, from its report. */
  job: { credits: string; seconds: string; reviews: string };
}

/** A model or tool used to make the films. It also shows up in the licence list. */
export interface FilmTool {
  name: string;
  /** What it does, as the end of a sentence: "makes the steam". */
  use: string;
  licence: string;
  licenceUrl?: string;
}
