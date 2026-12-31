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

export interface NamedShot extends Shot {
  /** Two or three words, shown under a close-up. */
  name: string;
}

/** A real ComfyUI graph: a screenshot that opens at full size, and the file to download. */
export interface Workflow {
  title: string;
  /** What the graph made and what it did not, in short sentences. */
  note: string;
  main: NamedShot;
  /** Up to three close-ups in one row. */
  details?: NamedShot[];
  /** Address of the cleaned file. Import it with `?url&no-inline`. */
  file: string;
  /** Name of the downloaded file. */
  fileName: string;
}

/** A model or tool used to make the films. It also shows up in the licence list. */
export interface FilmTool {
  name: string;
  /** What it does, as the end of a sentence: "makes the steam". */
  use: string;
  licence: string;
  licenceUrl?: string;
}

/** One video model in the comparison on a single shot. Every text comes from a report. */
export interface ShotModel {
  id: string;
  name: string;
  /** H.264, with `-movflags +faststart`. Sound is not used. */
  src: string;
  /** The same moment for every model. */
  poster: ImageMetadata;
  /** What this clip shows, for screen readers, without the full stop. */
  alt: string;
  /** A limit on the use of the clip, shown in bold. */
  warning?: string;
  time: string;
  cost: string;
  /** From 1 to 5, from the judge named in `judged`. */
  scores: { pattern: number; hand: number; water: number; background: number };
  licence: string;
  licenceUrl?: string;
  /** What went well and what did not, in one or two sentences. */
  note: string;
}

export interface ShotComparison {
  /** What the shot is, what every model got and how many tries it had. */
  shot: string;
  /** Who scored the films and how. */
  judged: string;
  notes: string[];
  models: ShotModel[];
}
