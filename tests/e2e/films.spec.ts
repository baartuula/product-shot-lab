import { expect, test, type Page } from '@playwright/test';
import { introDone, TEST_DATA, watch } from './helpers';

const film = (page: Page, n: number) => page.locator('[data-film]').nth(n);
const show = (page: Page, n: number) =>
  film(page, n).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
const state = (page: Page) =>
  page.locator('[data-film] video').evaluateAll((all) => (all as HTMLVideoElement[]).map((v) => ({ plays: !v.paused, sound: !v.muted })));

const canPlay = (page: Page) =>
  page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"') !== '');
/** Nothing is loaded and nothing has played since, so the browser shows the native poster. */
const poster = (page: Page, n: number) =>
  film(page, n).locator('video').evaluate((v: HTMLVideoElement) => v.poster !== '' && v.paused && v.readyState === 0 && v.currentTime === 0 && !v.played.length);

const OFF = { plays: false, sound: false };
const MUTED = { plays: true, sound: false };
const LOUD = { plays: true, sound: true };
/** The state of all films when only film `n` is on. */
const only = (n: number, on: typeof OFF, count = 4) => Array.from({ length: count }, (_, i) => (i === n ? on : OFF));
const none = only(-1, OFF);

test('a film plays muted in view, one at a time, and stops out of view', async ({ page }) => {
  const problems = watch(page);
  await page.goto(TEST_DATA);
  await show(page, 0);
  await expect.poll(() => state(page)).toEqual(only(0, MUTED));
  await expect.poll(() => poster(page, 0)).toBe(false);
  await show(page, 1);
  await expect.poll(() => state(page)).toEqual(only(1, MUTED));
  await page.locator('#numbers').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect.poll(() => state(page)).toEqual(none);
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
  await expect.poll(() => state(page)).toEqual(only(0, LOUD));

  // Pressed directly, so that the first film may still be on the screen.
  await second.evaluate((el: HTMLElement) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await second.click();
  await expect.poll(() => state(page)).toEqual(only(1, LOUD));
  await expect(first).toHaveAttribute('aria-pressed', 'false');

  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => state(page)).toEqual(none);
  await show(page, 1);
  await expect.poll(() => state(page)).toEqual(only(1, MUTED));
});

test('Pause holds the film, Play starts it again', async ({ page }) => {
  await page.goto(TEST_DATA);
  await show(page, 0);
  await expect.poll(() => state(page)).toEqual(only(0, MUTED));
  await page.getByRole('button', { name: 'Pause the Ground coffee film' }).click();
  await expect.poll(() => state(page)).toEqual(none);
  await page.evaluate(() => scrollBy({ top: 40, behavior: 'instant' }));
  await page.waitForTimeout(400);
  expect(await state(page)).toEqual(none);
  await page.getByRole('button', { name: 'Play the Ground coffee film' }).click();
  await expect.poll(() => state(page)).toEqual(only(0, MUTED));
});

test('a film that leaves the screen goes back to its poster, a paused one keeps its frame', async ({ page }) => {
  await page.goto(TEST_DATA);
  const video = film(page, 0).locator('video');
  const time = () => video.evaluate((v: HTMLVideoElement) => v.currentTime);
  const leave = () => page.locator('#numbers').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));

  await show(page, 0);
  await expect.poll(time).toBeGreaterThan(0.2);
  await leave();
  await expect.poll(() => poster(page, 0)).toBe(true);

  await show(page, 0);
  await expect.poll(time).toBeGreaterThan(0.2);
  await page.getByRole('button', { name: 'Pause the Ground coffee film' }).click();
  const frame = await time();
  await leave();
  await expect(film(page, 0)).not.toBeInViewport();
  await page.waitForTimeout(300);
  expect(Math.abs((await time()) - frame)).toBeLessThan(0.1);
  expect(await poster(page, 0)).toBe(false);
});

test('films load only near the screen', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().endsWith('.mp4') && asked.push(r.url()));
  await page.goto(TEST_DATA);
  await page.waitForTimeout(500);
  expect(asked.filter((u) => u.includes('sample-2'))).toEqual([]);
});

test('real films: nothing downloads before scrolling, then only near the screen, and at most one plays', async ({ page, browserName }, info) => {
  const asked = new Set<string>();
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.endsWith('.mp4')) asked.add(pathname);
  });
  // Counts the films that are not paused at every start, so nothing between two steps gets lost.
  await page.addInitScript(() => {
    const most = { films: 0 };
    Object.assign(window, { most });
    const count = () => {
      most.films = Math.max(most.films, [...document.querySelectorAll('video')].filter((v) => !v.paused).length);
    };
    for (const type of ['play', 'playing', 'pause']) document.addEventListener(type, count, true);
  });
  await page.goto('/');
  await introDone(page);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  expect([...asked], 'films asked for before scrolling').toEqual([]);
  const loaded = await page.locator('[data-film] video').evaluateAll((all) => (all as HTMLVideoElement[]).filter((v) => v.readyState > 0).length);
  expect(loaded, 'films with any data before scrolling').toBe(0);

  const plays = await canPlay(page);
  const films = await page.locator('[data-film] video').evaluateAll((all) => all.map((v) => (v as HTMLElement).dataset.src!));
  expect(films.length).toBeGreaterThan(0);
  const seen = new Set<string>();
  const end = await page.locator('#how-it-works').evaluate((el) => el.getBoundingClientRect().top + scrollY);
  for (let y = 0; y <= end; y += 150) {
    await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(100);
    const now = await page.locator('[data-film]').evaluateAll((all) =>
      all.map((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        const video = el.querySelector('video')!;
        return { src: video.dataset.src!, near: top < innerHeight + 400 && bottom > -400, on: !video.paused };
      }),
    );
    expect(now.filter((film) => film.on).length, `films playing at ${y}`).toBeLessThanOrEqual(1);
    for (const film of now) if (film.near) seen.add(film.src);
    for (const src of asked) expect([...seen], `${src} asked for at ${y}, far from the screen`).toContain(src);
  }
  expect(await page.evaluate(() => (window as unknown as { most: { films: number } }).most.films)).toBe(1);
  // WebKit can load films outside the network that Playwright sees. The other tests check there that films play.
  if (browserName === 'webkit') info.annotations.push({ type: 'not checked', description: 'the full list of film requests' });
  else if (plays) expect([...asked].sort()).toEqual([...films].sort());
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('the poster stays until someone presses Play', async ({ page }) => {
    await page.goto(TEST_DATA);
    await show(page, 0);
    await page.waitForTimeout(600);
    expect(await state(page)).toEqual(none);
    await expect(film(page, 0).locator('video')).not.toHaveAttribute('src');
    expect(await poster(page, 0)).toBe(true);
    await page.getByRole('button', { name: 'Play the Ground coffee film' }).click();
    await expect.poll(() => state(page)).toEqual(only(0, MUTED));
  });
});

test('every real film starts muted, can be heard, and stops out of view', async ({ page }, info) => {
  const problems = watch(page);
  await page.goto('/');
  const products = page.locator('.product').filter({ has: page.locator('[data-film]') });
  const count = await products.count();
  expect(count).toBeGreaterThan(0);
  // Some builds of the browsers cannot play H.264. The buttons must work there too.
  const plays = await canPlay(page);
  if (!plays) info.annotations.push({ type: 'not checked', description: 'this browser cannot play H.264, only the buttons were tested' });

  for (let n = 0; n < count; n++) {
    const product = products.nth(n);
    const name = await product.getByRole('heading').innerText();
    await test.step(name, async () => {
      const video = product.locator('video');
      const sound = product.getByRole('button', { name: `Sound for the ${name} film` });
      await expect(product.locator('.film-note')).toBeVisible();
      await expect(product.locator('.film-note')).not.toBeEmpty();
      await show(page, n);
      await expect(video).toHaveAttribute('src', /\.mp4$/);
      if (plays) {
        await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
        const seconds = await video.evaluate((v: HTMLVideoElement) => v.duration);
        expect(seconds).toBeGreaterThan(4.5);
        expect(seconds).toBeLessThan(6.6);
        await expect.poll(() => state(page)).toEqual(only(n, MUTED, count));
      }
      await expect(video).toHaveJSProperty('muted', true);
      await expect(sound).toHaveAttribute('aria-pressed', 'false');
      await sound.click();
      await expect(video).toHaveJSProperty('muted', false);
      await expect(sound).toHaveAttribute('aria-pressed', 'true');
      if (plays) await expect.poll(() => state(page)).toEqual(only(n, LOUD, count));
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await expect.poll(() => state(page)).toEqual(only(n, OFF, count));
      await expect.poll(() => poster(page, n)).toBe(true);
    });
  }
  expect(problems).toEqual([]);
});

// Measures the layout only. It cannot see a wrong drawing of the video layer: in Safari the film once stood
// half a frame to the right while its box was in the right place. That needs a look in real Safari.
for (const [name, url] of [['strona', '/'], ['strona-probna', TEST_DATA]] as const) {
  test(`${name}: the video box covers its frame while playing, after a scroll and after coming back`, async ({ page }, info) => {
    await page.goto(url);
    const plays = name === 'strona-probna' || (await canPlay(page));
    if (!plays) info.annotations.push({ type: 'not checked', description: 'this browser cannot play H.264, only the poster was measured' });
    const count = await page.locator('[data-film]').count();
    expect(count).toBeGreaterThan(0);
    for (let n = 0; n < count; n++) {
      const video = film(page, n).locator('video');
      const check = async (when: string) => {
        const box = await film(page, n).evaluate((el) => {
          const [a, b] = [el.getBoundingClientRect(), el.querySelector('video')!.getBoundingClientRect()];
          return { off: Math.max(...(['left', 'top', 'right', 'bottom'] as const).map((side) => Math.abs(a[side] - b[side]))), width: b.width, height: b.height };
        });
        expect(box.off, `film ${n}, ${when}`).toBeLessThan(1);
        expect(box.width, `film ${n}, ${when}`).toBeGreaterThan(200);
        expect(Math.abs(box.width - box.height), `film ${n}, ${when}: square`).toBeLessThan(1);
        await expect(video).toBeVisible();
      };
      const moving = async () => {
        if (!plays) return;
        const time = () => video.evaluate((v: HTMLVideoElement) => (v.paused ? 0 : v.currentTime));
        await expect.poll(time).toBeGreaterThan(0.1);
      };
      await check('before the start');
      await show(page, n);
      await moving();
      await check('while playing');
      await page.evaluate(() => scrollBy({ top: 60, behavior: 'instant' }));
      await page.waitForTimeout(200);
      await moving();
      await check('after a scroll');
      await page.locator('#numbers').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
      await expect.poll(() => poster(page, n)).toBe(true);
      await check('out of view');
      await show(page, n);
      await moving();
      await check('after coming back');
    }
  });
}
