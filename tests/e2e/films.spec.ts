import { expect, test, type Page } from '@playwright/test';
import { TEST_DATA, watch } from './helpers';

const film = (page: Page, n: number) => page.locator('[data-film]').nth(n);
const show = (page: Page, n: number) =>
  film(page, n).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
const state = (page: Page) =>
  page.locator('[data-film] video').evaluateAll((all) => (all as HTMLVideoElement[]).map((v) => ({ plays: !v.paused, sound: !v.muted })));

const OFF = { plays: false, sound: false };
const MUTED = { plays: true, sound: false };
const LOUD = { plays: true, sound: true };

test('a film plays muted in view, one at a time, and stops out of view', async ({ page }) => {
  const problems = watch(page);
  await page.goto(TEST_DATA);
  await show(page, 0);
  await expect.poll(() => state(page)).toEqual([MUTED, OFF]);
  await expect(film(page, 0)).toHaveClass(/started/);
  await show(page, 1);
  await expect.poll(() => state(page)).toEqual([OFF, MUTED]);
  await page.locator('#numbers').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect.poll(() => state(page)).toEqual([OFF, OFF]);
  expect(problems).toEqual([]);
});

test('sound is off at the start and only one film can have it', async ({ page }) => {
  await page.goto(TEST_DATA);
  await show(page, 0);
  const first = page.getByRole('button', { name: 'Sound for the Ground coffee film' });
  const second = page.getByRole('button', { name: 'Sound for the Eucalyptus oil film' });
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toContainText('on');
  await expect.poll(() => state(page)).toEqual([LOUD, OFF]);

  // Pressed directly, so that the first film may still be on the screen.
  await second.evaluate((el: HTMLElement) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await second.click();
  await expect.poll(() => state(page)).toEqual([OFF, LOUD]);
  await expect(first).toHaveAttribute('aria-pressed', 'false');

  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => state(page)).toEqual([OFF, OFF]);
  await show(page, 1);
  await expect.poll(() => state(page)).toEqual([OFF, MUTED]);
});

test('Pause holds the film, Play starts it again', async ({ page }) => {
  await page.goto(TEST_DATA);
  await show(page, 0);
  await expect.poll(() => state(page)).toEqual([MUTED, OFF]);
  await page.getByRole('button', { name: 'Pause the Ground coffee film' }).click();
  await expect.poll(() => state(page)).toEqual([OFF, OFF]);
  await page.evaluate(() => scrollBy({ top: 40, behavior: 'instant' }));
  await page.waitForTimeout(400);
  expect(await state(page)).toEqual([OFF, OFF]);
  await page.getByRole('button', { name: 'Play the Ground coffee film' }).click();
  await expect.poll(() => state(page)).toEqual([MUTED, OFF]);
});

test('films load only near the screen', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().endsWith('.webm') && asked.push(r.url()));
  await page.goto(TEST_DATA);
  await page.waitForTimeout(500);
  expect(asked.filter((u) => u.includes('sample-2'))).toEqual([]);
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('the poster stays until someone presses Play', async ({ page }) => {
    await page.goto(TEST_DATA);
    await show(page, 0);
    await page.waitForTimeout(600);
    expect(await state(page)).toEqual([OFF, OFF]);
    await expect(film(page, 0).locator('video')).not.toHaveAttribute('src');
    await expect(film(page, 0).getByRole('img')).toBeVisible();
    await page.getByRole('button', { name: 'Play the Ground coffee film' }).click();
    await expect.poll(() => state(page)).toEqual([MUTED, OFF]);
  });
});

test('the real lamp film starts muted and the button turns the sound on', async ({ page }, info) => {
  const problems = watch(page);
  await page.goto('/');
  const sound = page.getByRole('button', { name: 'Sound for the Brass desk lamp film' });
  const box = page.locator('[data-film]').filter({ has: sound });
  const video = box.locator('video');
  await expect(page.getByText('This film is a 3D render from Blender, not video from a generative model.')).toBeVisible();
  // Some builds of Chromium cannot play H.264. The buttons must work there too.
  const plays = await video.evaluate((v: HTMLVideoElement) => v.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"') !== '');
  if (!plays) info.annotations.push({ type: 'not checked', description: 'this browser cannot play H.264, only the buttons were tested' });

  await box.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(video).toHaveAttribute('src', /lamp.*\.mp4$/);
  if (plays) {
    await expect(box).toHaveClass(/started/);
    expect(await video.evaluate((v: HTMLVideoElement) => v.duration)).toBeCloseTo(6.5, 1);
  }
  await expect(video).toHaveJSProperty('muted', true);
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(video).toHaveJSProperty('muted', false);
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  if (plays) await expect(video).toHaveJSProperty('paused', false);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect(video).toHaveJSProperty('muted', true);
  await expect(video).toHaveJSProperty('paused', true);
  expect(problems).toEqual([]);
});
