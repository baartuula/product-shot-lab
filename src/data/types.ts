import type { ImageMetadata } from 'astro';

export interface Shot {
  src: ImageMetadata;
  alt: string;
}

export interface Film {
  /** 1:1, 4.5-6.5 s, with music. Import the .mp4 file at the top of work.ts. */
  src: string;
  /** A sharp frame with the product in motion, 1:1. It stands there before the film starts and after it leaves the screen. */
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

/** The real workflow, shown in step 4. */
export interface Workflow {
  /** Cleaned screenshots of the graph, at least 2688 px wide. */
  shots: Shot[];
  /** Address of the cleaned file. Import it with `?url&no-inline`. */
  file: string;
  /** Name of the downloaded file. */
  fileName: string;
  /** What the graph is and what it made, in one or two sentences. */
  note: string;
}

/** A model or tool used to make the films. It also shows up in the licence list. */
export interface FilmTool {
  name: string;
  /** What it does, as the end of a sentence: "makes the steam". */
  use: string;
  licence: string;
  licenceUrl?: string;
}
