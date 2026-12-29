// Checks the contrast measurement of the browser tests, without a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { compare, MARK } from './e2e/contrast.ts';

const INK = 'rgb(31,23,18)';
const BROWN = 'rgb(120,85,60)';
// Strokes as thin as the letters of the header, with curves and slants, so their edges are soft.
const picture = (back, letters) =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="30"><rect width="120" height="30" fill="${back}"/>
      <g fill="none" stroke="${letters ?? 'none'}" stroke-width="2.7">
        <path d="M8.3 23V7.2h5a4.6 4.6 0 0 1 0 9.2h-5M27 23l6.4-16L40 23M30 17.6h7"/>
        <circle cx="55.4" cy="15.3" r="6.6"/><path d="M71.6 7v14.5h9M90 23l9-16M94 7l9 16"/>
      </g></svg>`),
  ).png().toBuffer();
const measure = async (back, letters) => {
  const images = await Promise.all([picture(back, letters), picture(back), picture(back, `rgb(${MARK})`)]);
  return { ...(await compare(...images)), image: images[0] };
};

test('contrast: dark letters with soft edges on white pass', async () => {
  const { lowest, letters, image } = await measure('#fff', INK);
  const { data } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const soft = data.filter((v, i) => i % 3 === 0 && v >= 225 && v < 250).length;
  assert.ok(soft > 5, 'the picture has the almost white pixels that once counted as white letters');
  assert.ok(letters > 100, `${letters} pixels`);
  assert.ok(lowest > 15, `${lowest}`);
});

test('contrast: white letters on brown pass', async () => {
  const { lowest, letters } = await measure(BROWN, '#fff');
  assert.ok(letters > 100 && lowest >= 4.5, `${lowest}`);
});

test('contrast: white letters on white fail', async () => {
  const { lowest, letters } = await measure('#fff', '#fff');
  assert.ok(letters > 100);
  assert.equal(lowest, 1);
});

test('contrast: dark letters on brown fail', async () => {
  const { lowest, letters } = await measure(BROWN, INK);
  assert.ok(letters > 100 && lowest < 4.5, `${lowest}`);
});
