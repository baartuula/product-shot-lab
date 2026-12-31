import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { introDone, loadAll, OUT, TEST_DATA, watch } from './helpers';

const ad = (page: Page) => page.locator('.evening > [data-clip]');
const guide = (page: Page) => page.locator('.guide [data-clip]');
const play = (page: Page) => ad(page).locator('[data-clip-play]');
const pick = (page: Page, name: string) => ad(page).locator('label', { hasText: name }).click();
const film = (page: Page) =>
  ad(page).locator('video').evaluate((v: HTMLVideoElement) => ({ plays: !v.paused, at: v.currentTime, muted: v.muted, src: v.getAttribute('src') ?? '', poster: v.poster, shape: v.videoWidth / v.videoHeight }));
const show = (page: Page) => ad(page).locator('.clip-stage').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

async function open(page: Page) {
  const asked: string[] = [];
  page.on('request', (r) => {
    const file = /(evening-\w+-\w+|guide-and-result)\.[^/]*mp4/.exec(r.url());
    if (file && !asked.includes(file[1]!)) asked.push(file[1]!);
  });
  await page.goto('/');
  await introDone(page);
  await show(page);
  return asked;
}

test.beforeEach(async ({ page }) => {
  const canPlay = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"') !== '');
  test.skip(!canPlay, 'this browser cannot play H.264');
});

test('the ad starts with sound after a press, and only the chosen film is downloaded', async ({ page }) => {
  const problems = watch(page);
  const asked = await open(page);
  await page.waitForTimeout(500);
  expect(asked, 'nothing before Play').toEqual([]);
  expect((await film(page)).poster).toContain('title-16x9-en');

  await pick(page, '9:16');
  await pick(page, 'Svenska');
  expect((await film(page)).poster).toContain('title-9x16-sv');
  expect(asked, 'a choice alone downloads no film').toEqual([]);

  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await expect.poll(async () => (await film(page)).at).toBeGreaterThan(0.2);
  const now = await film(page);
  expect(now.muted, 'with sound').toBe(false);
  expect(now.shape).toBeCloseTo(9 / 16, 2);
  expect(asked).toEqual(['evening-9x16-sv']);
  expect(problems).toEqual([]);
});

test('a change of format or language goes on from the same moment and moves nothing', async ({ page }) => {
  const asked = await open(page);
  const place = () =>
    page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return [box('.evening .clip-stage').height, box('.ad-text').top + scrollY, box('#how-it-works').top + scrollY].map(Math.round);
    });
  // Lazy photos below keep their space, so the page is measured as it stands.
  const before = await place();
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await ad(page).locator('video').evaluate((v: HTMLVideoElement) => (v.currentTime = 5));
  await expect.poll(async () => (await film(page)).at).toBeGreaterThan(5);

  for (const [name, file, shape] of [['1:1', 'evening-1x1-en', 1], ['9:16', 'evening-9x16-en', 9 / 16], ['Svenska', 'evening-9x16-sv', 9 / 16], ['16:9', 'evening-16x9-sv', 16 / 9]] as const) {
    await pick(page, name);
    await expect(play(page)).toHaveText('Pause the ad');
    await expect.poll(async () => (await film(page)).at, name).toBeGreaterThan(4.9);
    const now = await film(page);
    expect(now.src).toContain(file);
    expect(now.shape).toBeCloseTo(shape, 2);
    expect(now.plays).toBe(true);
    expect(await place(), `${name}: nothing moves`).toEqual(before);
  }
  expect(asked).toEqual(['evening-16x9-en', 'evening-1x1-en', 'evening-9x16-en', 'evening-9x16-sv', 'evening-16x9-sv']);
});

test('the keyboard is enough, and the sound button works', async ({ page }) => {
  await open(page);
  await ad(page).getByRole('radio', { name: '16:9' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(ad(page).getByRole('radio', { name: '1:1' })).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(ad(page).getByRole('radio', { name: 'Svenska' })).toBeChecked();
  expect((await film(page)).poster).toContain('title-1x1-sv');
  await page.keyboard.press('Tab');
  await expect(play(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(play(page)).toHaveText('Pause the ad');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  const sound = ad(page).locator('[data-clip-sound]');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await expect(sound).toContainText('off');
  expect((await film(page)).muted).toBe(true);
});

test('at the end the title stays, and Play starts from the beginning', async ({ page }) => {
  await open(page);
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await ad(page).locator('video').evaluate((v: HTMLVideoElement) => (v.currentTime = v.duration - 0.4));
  await expect(play(page)).toHaveText('Play the ad');
  expect((await film(page)).at).toBeGreaterThan(12);
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  expect((await film(page)).at).toBeLessThan(5);
});

test('only one film plays: the ad, the guide, the product films and the steam pair', async ({ page }) => {
  await open(page);
  const playing = () => page.locator('video').evaluateAll((all) => (all as HTMLVideoElement[]).filter((v) => !v.paused).map((v) => v.closest('[data-film]') ? 'product' : v.closest('[data-steam]') ? 'steam' : v.closest('.guide') ? 'guide' : 'ad'));
  const press = (selector: string) => page.locator(selector).first().evaluate((el: HTMLElement) => el.click());
  await play(page).click();
  await expect.poll(playing).toEqual(['ad']);
  // Pressed from the script, so that the ad is still on the screen.
  const stopped = await page.evaluate(() => {
    document.querySelector<HTMLElement>('.guide [data-clip-play]')!.click();
    return document.querySelector<HTMLVideoElement>('.evening > .clip video')!.paused;
  });
  expect(stopped, 'the guide stops the ad').toBe(true);
  await expect(play(page)).toHaveText('Play the ad');

  await show(page);
  await press('.evening > .clip [data-clip-play]');
  await expect.poll(playing).toEqual(['ad']);
  await press('[data-steam] button');
  await expect(play(page)).toHaveText('Play the ad');
  expect(await playing()).not.toContain('product');

  await show(page);
  await press('.evening > .clip [data-clip-play]');
  await expect.poll(playing).toEqual(['ad']);
  await press('[data-film] [data-play]');
  await expect(play(page)).toHaveText('Play the ad');
});

test('out of view the ad stops and does not start again on its own', async ({ page }) => {
  await open(page);
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await page.locator('#numbers').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect.poll(async () => (await film(page)).plays).toBe(false);
  await show(page);
  await page.waitForTimeout(400);
  expect((await film(page)).plays).toBe(false);
  await expect(play(page)).toHaveText('Play the ad');
});

test('when the film does not load, there is a message and Play works again', async ({ page }) => {
  await page.route(/evening-.*\.mp4/, (route) => route.abort());
  await open(page);
  await play(page).click();
  await expect(ad(page).getByRole('status')).toHaveText('The film did not start. Press Play to try again.');
  await expect(play(page)).toHaveText('Play the ad');
  await page.unroute(/evening-.*\.mp4/);
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await expect(ad(page).getByRole('status')).toBeEmpty();
});

test('the guide and its result play as one silent film', async ({ page }) => {
  const asked = await open(page);
  await guide(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await guide(page).getByRole('button', { name: 'Play both' }).click();
  await expect(guide(page).getByRole('button', { name: 'Pause both' })).toBeVisible();
  expect(asked).toEqual(['guide-and-result']);
  expect(await guide(page).locator('video').evaluate((v: HTMLVideoElement) => v.muted && v.loop)).toBe(true);
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('nothing moves until Play', async ({ page }) => {
    const asked = await open(page);
    await page.waitForTimeout(500);
    expect(asked).toEqual([]);
    await play(page).click();
    await expect(play(page)).toHaveText('Pause the ad');
  });
});

test('without JavaScript there are links to all films and no dead buttons', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto('/');
  await expect(ad(page).getByRole('link')).toHaveCount(6);
  await expect(ad(page).locator('.ad-pickers')).toBeHidden();
  await expect(play(page)).toBeHidden();
  await context.close();
});

test('nothing sticks out, axe finds no problems, screenshots', async ({ page }, info) => {
  await open(page);
  await page.locator('.ad-text summary').click();
  for (const width of info.project.name === '390' ? [320, 390, 768] : [1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await loadAll(page);
    const seen = await page.locator('#evening').evaluate((section) => ({
      out: [...section.querySelectorAll('*')].filter((el) => el.checkVisibility() && !el.closest('.sr') && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)).map((el) => `${el.tagName}.${el.className}`),
      small: [...section.querySelectorAll('button, summary, label')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 43.99).map((el) => el.textContent),
      crops: [...section.querySelectorAll('.crops img')].map((img) => Math.round(img.getBoundingClientRect().height)),
    }));
    expect(seen.out, `${width}`).toEqual([]);
    expect(seen.small, `${width}: room for a finger`).toEqual([]);
    expect(Math.max(...seen.crops) - Math.min(...seen.crops), `${width}: crops equally high`).toBeLessThanOrEqual(3);
    await page.locator('#evening').screenshot({ path: `${OUT}/evening-${width}.png` });
  }
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
  const found = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (where: string) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } };
    return (await axe.run('#evening')).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`);
  });
  expect(found).toEqual([]);
});

test('the model comparison shows up only when it has data', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('.shot-models')).toHaveCount(0);
  await page.goto(TEST_DATA);
  await expect(page.locator('.shot-models [data-model]')).toHaveCount(4);
  await loadAll(page);
  await page.locator('.shot-models').screenshot({ path: `${OUT}/shot-models-${info.project.name}.png` });
});
