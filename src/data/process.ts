// Real material for "How it works". Sources are listed in README.md.

/** From the order for the bottle job, translated from Polish. */
export const brief = [
  ['Product', 'Eucalyptus oil'],
  ['Method', 'Same as the coffee'],
  ['Takes', '2, in one job'],
  ['Limit', '10 credits'],
  ['Repeats', 'None'],
];

/** Three rows of the script for a coffee film. Values are unchanged. */
export const script = [
  {
    time: '0-0.33 s',
    frames: '1-8',
    screen: 'The bag drops onto a dimmed table with a mug and loose beans.',
    camera: 'Full frame, a=-18° (camera on the left), still.',
    light: 'Both Sun lights in Blender at 45% of target power.',
  },
  {
    time: '0.33-2.0 s',
    frames: '9-48',
    screen: 'The beans jump and spin in slow motion, the mug shakes, bright bands of sun hit the wall and the bag.',
    camera: 'Slow arc, a=-18° to -14°, constant speed.',
    light: 'Frames 9-18: both from 45% to 100%.',
  },
  {
    time: '2.0-2.8 s',
    frames: '49-68',
    screen: 'The camera swings round to the front and flies up to the name.',
    camera: 'Arc a=-14° to 0°, hard braking: p = 1-(1-t)^4. Stop in frame 68.',
    light: 'Both at 100%.',
  },
];

/**
 * Who sets the criteria and who approved the results. The only sentence on the page about approval,
 * shown in step 5. It says "visuals" on purpose: the music of the films is not approved yet.
 * A new film goes on the page only after Bartosz approves it, and then the number of films changes here too.
 */
export const approval = 'Bartosz sets the criteria and approved all four photos and the visuals of all four films.';

export const review = {
  quote: 'Distorted white charging symbol, changed arcs and centre icon.',
  by: 'GPT on the lamp, verdict: fail. Translated from Polish.',
};
