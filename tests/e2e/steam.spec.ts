import { createRequire } from 'node:module';
import { expect, test, type Page, type Route } from '@playwright/test';
import { introDone, OUT, watch } from './helpers';

const steam = (page: Page) => page.locator('[data-steam]');
const button = (page: Page) => steam(page).getByRole('button');
const show = (page: Page) => page.locator('.steam-pair').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
const films = (page: Page) =>
  steam(page).locator('video').evaluateAll((all) => (all as HTMLVideoElement[]).map((v) => ({ plays: !v.paused, at: v.currentTime, muted: v.muted, src: v.hasAttribute('src') })));
const plays = async (page: Page) => (await films(page)).map((f) => f.plays);
const others = (page: Page) => page.locator('[data-film] video').evaluateAll((all) => (all as HTMLVideoElement[]).filter((v) => !v.paused).length);
const canPlay = (page: Page) => page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"') !== '');

async function open(page: Page) {
  await page.goto('/');
  await introDone(page);
  await show(page);
}
async function play(page: Page) {
  await button(page).click();
  await expect.poll(() => plays(page)).toEqual([true, true]);
  await expect(button(page)).toHaveText('Pause both films');
}

test.beforeEach(async ({ page }) => {
  test.skip(!(await canPlay(page)), 'this browser cannot play H.264');
});

test('nothing is downloaded or moves until Play, then one button starts and pauses both', async ({ page }) => {
  const problems = watch(page);
  const asked: string[] = [];
  page.on('request', (r) => /steam-.*\.mp4$/.test(r.url()) && asked.push(r.url()));
  await page.goto('/');
  await introDone(page);
  await page.waitForTimeout(500);
  expect(asked, 'before scrolling').toEqual([]);
  await show(page);
  await page.waitForTimeout(500);
  expect(await plays(page)).toEqual([false, false]);

  await expect(button(page)).toHaveText('Play both films');
  await button(page).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => plays(page)).toEqual([true, true]);
  expect(new Set(asked).size).toBe(2);
  await expect.poll(async () => Math.min(...(await films(page)).map((f) => f.at))).toBeGreaterThan(0.3);
  const now = await films(page);
  expect(Math.abs(now[0]!.at - now[1]!.at), 'both show the same moment').toBeLessThan(0.25);
  expect(now.every((f) => f.muted)).toBe(true);

  await expect(button(page)).toHaveText('Pause both films');
  await page.keyboard.press('Space');
  await expect.poll(() => plays(page)).toEqual([false, false]);
  await expect(button(page)).toHaveText('Play both films');
  await play(page);
  expect(problems).toEqual([]);
});

test('after the end both start again together', async ({ page }) => {
  await open(page);
  await play(page);
  await steam(page).locator('video').evaluateAll((all) => (all as HTMLVideoElement[]).forEach((v) => (v.currentTime = 4.6)));
  await expect.poll(async () => Math.max(...(await films(page)).map((f) => f.at)), { intervals: [50] }).toBeLessThan(2);
  await expect.poll(() => plays(page)).toEqual([true, true]);
  const now = await films(page);
  expect(Math.abs(now[0]!.at - now[1]!.at)).toBeLessThan(0.25);
});

test('the pair and the product films stop each other', async ({ page }) => {
  await open(page);
  const product = page.locator('[data-film]').first();
  await product.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => others(page)).toBe(1);
  // Pressed from the script, so that the product film is still on the screen.
  await button(page).evaluate((el: HTMLElement) => el.click());
  expect(await others(page), 'the pair stops a product film').toBe(0);

  await show(page);
  await expect(button(page)).toHaveText(/^(Play|Pause) both films$/);
  if ((await button(page).innerText()).startsWith('Play')) await button(page).click();
  await expect.poll(() => plays(page)).toEqual([true, true]);
  const paused = await product.locator('[data-play]').evaluate((el: HTMLElement) => {
    el.click();
    return [...document.querySelectorAll<HTMLVideoElement>('[data-steam] video')].map((v) => v.paused);
  });
  expect(paused, 'a product film stops the pair').toEqual([true, true]);
  await expect(button(page)).toHaveText('Play both films');
});

test('out of view the pair stops and goes back to its posters', async ({ page }) => {
  await open(page);
  await play(page);
  await page.locator('#numbers').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect.poll(async () => (await films(page)).map(({ plays, src }) => ({ plays, src }))).toEqual(Array(2).fill({ plays: false, src: false }));
  await show(page);
  await page.waitForTimeout(400);
  expect(await plays(page), 'it does not start again on its own').toEqual([false, false]);
  await expect(button(page)).toHaveText('Play both films');
});

test('when one film does not load, the button works and the posters and facts stay', async ({ page }) => {
  await page.route(/steam-mac.*\.mp4$/, (route) => route.abort());
  await open(page);
  await button(page).click();
  await expect(steam(page).getByRole('status')).toHaveText('The films did not start. Press Play to try again.');
  await expect(button(page)).toHaveText('Play both films');
  expect((await films(page)).map((f) => f.src)).toEqual([false, false]);
  await expect(page.locator('.steam-facts table')).toBeVisible();
  await page.unroute(/steam-mac.*\.mp4$/);
  await play(page);
  await expect(steam(page).getByRole('status')).toBeEmpty();
});

test('when one film hangs, the start ends after 20 s and Play works again', async ({ page }) => {
  const held: Route[] = [];
  await page.route(/steam-mac.*\.mp4$/, (route) => void held.push(route)); // no answer and no error
  await open(page);
  await page.clock.install();
  await button(page).click();
  await expect(button(page)).toHaveText('Loading both films');
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await page.clock.fastForward(12_000);
  await expect(button(page)).toHaveText('Loading both films');
  expect(await plays(page), 'the ready film waits for the other one').toEqual([false, false]);

  await page.clock.fastForward(9_000);
  await expect(steam(page).getByRole('status')).toHaveText('The films did not start. Press Play to try again.');
  await expect(button(page)).toHaveText('Play both films');
  expect((await films(page)).map(({ plays, src }) => ({ plays, src }))).toEqual(Array(2).fill({ plays: false, src: false }));

  // The late answer to the old start changes nothing.
  await page.unroute(/steam-mac.*\.mp4$/);
  for (const route of held) await route.continue().catch(() => {});
  await page.waitForTimeout(500);
  expect(await plays(page)).toEqual([false, false]);
  await expect(button(page)).toHaveText('Play both films');

  await play(page);
  await expect(steam(page).getByRole('status')).toBeEmpty();
  await page.clock.fastForward(21_000);
  expect(await plays(page), 'the limit ends with a good start').toEqual([true, true]);
});

test('a refused start leaves the button ready', async ({ page }) => {
  await open(page);
  await steam(page).locator('video').last().evaluate((v: HTMLVideoElement) => {
    v.play = () => Promise.reject(new DOMException('refused', 'NotAllowedError'));
  });
  await button(page).click();
  await expect(steam(page).getByRole('status')).not.toBeEmpty();
  await expect(button(page)).toHaveText('Play both films');
  expect(await plays(page)).toEqual([false, false]);
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('the pair stands still until Play', async ({ page }) => {
    await open(page);
    await page.waitForTimeout(500);
    expect((await films(page)).map(({ plays, src }) => plays || src)).toEqual([false, false]);
    await play(page);
  });
});

test('both films stand side by side in the same cut, nothing sticks out', async ({ page }, info) => {
  await open(page);
  for (const width of info.project.name === '390' ? [320, 390, 599, 768] : [900, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const seen = await page.locator('.steam').evaluate((el) => {
      const box = (e: Element) => e.getBoundingClientRect();
      const [a, b] = [...el.querySelectorAll('figure')].map(box);
      const [c, d] = [...el.querySelectorAll('video')].map(box);
      return {
        beside: b!.left >= a!.right && Math.abs(a!.top - b!.top) < 1,
        apart: Math.max(...[[a!, b!], [c!, d!]].flatMap(([x, y]) => [Math.abs(x!.width - y!.width), Math.abs(x!.height - y!.height)])),
        shape: a!.width / a!.height,
        button: box(el.querySelector('button')!).height,
        out: [...el.querySelectorAll('*')].filter((e) => !e.closest('.sr') && e.getClientRects().length && (box(e).right > innerWidth + 1 || box(e).left < -1)).length,
        wide: document.documentElement.scrollWidth,
      };
    });
    expect(seen.beside, `${width}: side by side`).toBe(true);
    expect(seen.apart, `${width}: same size`).toBeLessThan(0.6);
    expect(seen.shape, `${width}: the mug and the steam on a phone, else the whole frame`).toBeCloseTo(width < 600 ? 300 / 480 : 1, 1);
    expect(seen.button, `${width}: room for a finger`).toBeGreaterThanOrEqual(44);
    expect(seen.out, `${width}: nothing sticks out`).toBe(0);
    expect(seen.wide, `${width}: no sideways scroll`).toBeLessThanOrEqual(width);
  }
});

test('without JavaScript: posters and links to both files', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('[data-steam] .steam-links a')).toHaveText(['Watch the Cloud film (MP4)', 'Watch the MacBook film (MP4)']);
  await expect(page.locator('[data-steam] button')).toBeHidden();
  for (const video of await page.locator('[data-steam] video').all()) await expect(video).toHaveAttribute('poster', /\.webp$/);
  await context.close();
});

test('axe finds no problems and a screenshot of the films', async ({ page }, info) => {
  await open(page);
  await page.waitForLoadState('networkidle');
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
  const found = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (where: string) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } };
    return (await axe.run('.steam')).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`);
  });
  expect(found).toEqual([]);
  await page.locator('.steam').screenshot({ path: `${OUT}/local-film-${info.project.name}.png` });
});
