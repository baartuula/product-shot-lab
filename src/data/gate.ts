// The Product Quality Gate node. Every number comes from the `comfyui-quality-gate` folder (see README.md):
// README.md, tests/last-run.txt and evaluation/results/comfyui-loader/summary.md.

/** Four of the ten pictures of the later series. The photos are the ones in src/assets/series. */
export const decisions = [
  { id: 'tea-box', name: 'Tea box', decision: 'PASS', right: true, text: 'All the print is right, shape and colour match.' },
  {
    id: 'hand-soap',
    name: 'Hand soap',
    decision: 'REVIEW',
    right: true,
    text: 'Some print is too small to check and the bottle is not where it was planned. The node did not see that the small print is garbled.',
  },
  { id: 'dutch-oven', name: 'Dutch oven', decision: 'REJECT', right: true, text: 'The logo "amazonbasics" on the knob reads "oruasonbaslce".' },
  { id: 'planter', name: 'Planter', decision: 'PASS', right: false, text: 'Wrong answer. The glaze has blotches, and the node does not compare surface texture.' },
];

/** With the shop photos decoded by ComfyUI, as a user of the node gets them. */
export const results = [
  { set: 'Edited photos, products used for tuning', pictures: 104, broken: 68, passed: 0, good: 36, rejected: 0, review: 12 },
  { set: 'Edited photos, six later products', pictures: 98, broken: 62, passed: 3, good: 36, rejected: 0, review: 16 },
  { set: 'AI pictures, products used for tuning', pictures: 13, broken: 7, passed: 0, good: 6, rejected: 0, review: 6 },
  { set: 'AI pictures, later series, not used for tuning', pictures: 10, broken: 5, passed: 2, good: 5, rejected: 0, review: 3 },
];
export const measured = results.reduce((n, r) => n + r.pictures, 0);
export const goodRejected = results.reduce((n, r) => n + r.rejected, 0);
/** Decisions that changed between shop photos decoded by Pillow and by ComfyUI. */
export const decoderChanges = 3;
export const tests = { passed: 40, all: 40 };
export const comfy = '0.50.0';

export const licences = [
  { name: 'The node itself', use: 'our Python code', licence: 'MIT' },
  { name: 'RapidOCR and the PaddleOCR weights', use: 'read the print', licence: 'Apache 2.0' },
  { name: 'ONNX Runtime', use: 'runs the text reader', licence: 'MIT' },
  { name: 'NumPy', use: 'the measurements', licence: 'BSD-3-Clause and other permissive ones' },
  { name: 'OpenCV', use: 'image processing', licence: 'Apache 2.0, the package includes LGPL parts (FFmpeg, Qt)' },
  { name: 'Shapely', use: 'outlines', licence: 'BSD-3-Clause, the package includes an LGPL part (GEOS)' },
  { name: 'tqdm', use: 'comes with the text reader', licence: 'MIT and MPL-2.0' },
  { name: 'Pillow, PyYAML, pyclipper, six, protobuf, FlatBuffers, packaging', use: 'small libraries', licence: 'MIT-CMU, MIT, BSD or Apache 2.0' },
  { name: 'ComfyUI', use: 'the host program, not included', licence: 'GPL-3.0, commercial use allowed, copyleft' },
];
