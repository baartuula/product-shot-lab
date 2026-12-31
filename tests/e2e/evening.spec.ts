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

test('the ad starts with sound after a press, and only the chosen film is downloaded', async ({ page }, info) => {
  const problems = watch(page);
  const asked = await open(page);
  await page.waitForTimeout(500);
  expect(asked, 'nothing before Play').toEqual([]);
  // A wide film would leave most of the frame on a phone black.
  const phone = info.project.name === '390';
  await expect(ad(page).getByRole('radio', { name: phone ? '1:1' : '16:9' })).toBeChecked();
  expect((await film(page)).poster).toContain(phone ? 'title-1x1-en' : 'title-16x9-en');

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
  await pick(page, '16:9');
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

test('quick changes before the new film loads keep the moment', async ({ page }) => {
  await open(page);
  await pick(page, '16:9');
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await ad(page).locator('video').evaluate((v: HTMLVideoElement) => (v.currentTime = 6));
  await expect.poll(async () => (await film(page)).at).toBeGreaterThan(6);
  // In one go, so that none of the films in between can load.
  const loaded = await ad(page).evaluate((box) =>
    ['1x1', '9x16', 'sv'].map((value) => {
      box.querySelector<HTMLInputElement>(`input[value="${value}"]`)!.click();
      return box.querySelector('video')!.readyState;
    }),
  );
  expect(loaded).toEqual([0, 0, 0]);
  await expect(play(page)).toHaveText('Pause the ad');
  await expect.poll(async () => (await film(page)).at).toBeGreaterThan(5.9);
  const now = await film(page);
  expect(now.src).toContain('evening-9x16-sv');
  expect(now.plays).toBe(true);
});

test('on a phone Play downloads only the square film, and nothing moves', async ({ page }, info) => {
  test.skip(info.project.name !== '390', 'phone only');
  const asked = await open(page);
  const height = () => ad(page).locator('.clip-stage').evaluate((el) => Math.round(el.getBoundingClientRect().height));
  const before = await height();
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await expect.poll(async () => (await film(page)).at).toBeGreaterThan(0.2);
  expect((await film(page)).shape).toBeCloseTo(1, 2);
  expect(asked).toEqual(['evening-1x1-en']);
  expect(await height()).toBe(before);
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
  const playing = () => page.locator('video').evaluateAll((all) => (all as HTMLVideoElement[]).filter((v) => !v.paused).map((v) => v.closest('[data-film]') ? 'product' : v.closest('[data-steam]') ? 'steam' : v.closest('.guide') ? 'guide' : v.closest('.shot-models') ? 'models' : 'ad'));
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
  await expect(models(page).locator('.steam-links a')).toHaveText(['Wan 2.2 5B', 'LTX-2.5 distilled', 'HappyWan', 'Kling 4.5 preview'].map((name) => `Watch the ${name} film (MP4)`));
  await expect(models(page).locator('button')).toBeHidden();
  await expect(play(page)).toBeHidden();
  await context.close();
});

test('when the scripts do not load, the links to the films stay', async ({ page }) => {
  await page.goto('/');
  await expect(play(page)).toBeVisible();
  await expect(ad(page).locator('.clip-files')).toBeHidden();

  let scripts = 0;
  await page.route((url) => url.pathname === '/', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/type="module"/g, () => (scripts++, 'type="not-run"'));
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  expect(scripts, 'the page has modules to stop').toBeGreaterThan(0);
  await expect(ad(page).getByRole('link')).toHaveCount(6);
  await expect(guide(page).getByRole('link')).toHaveCount(1);
  await expect(ad(page).locator('.ad-pickers')).toBeHidden();
  await expect(play(page)).toBeHidden();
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

const models = (page: Page) => page.locator('.shot-models');
const modelFilms = (page: Page) =>
  models(page).locator('video').evaluateAll((all) => (all as HTMLVideoElement[]).map((v) => ({ plays: !v.paused, at: v.currentTime, muted: v.muted, src: v.hasAttribute('src') })));
const modelPlays = async (page: Page) => (await modelFilms(page)).filter((f) => f.plays).length;
const showModels = (page: Page) => models(page).locator('.model-films').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

test('four models: nothing is downloaded before Play, then one button starts and pauses all', async ({ page }) => {
  const problems = watch(page);
  const asked = new Set<string>();
  page.on('request', (r) => {
    const file = /\/(model-\w+)\.[^/]*mp4/.exec(r.url());
    if (file) asked.add(file[1]!);
  });
  await open(page);
  await showModels(page);
  await page.waitForTimeout(500);
  expect([...asked]).toEqual([]);
  expect((await modelFilms(page)).map((f) => f.src)).toEqual([false, false, false, false]);

  const button = models(page).getByRole('button');
  await expect(button).toHaveText('Play all 4 films');
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveText('Pause all 4 films');
  await expect.poll(async () => Math.min(...(await modelFilms(page)).map((f) => f.at))).toBeGreaterThan(0.3);
  const now = await modelFilms(page);
  expect(now.every((f) => f.plays && f.muted)).toBe(true);
  const at = now.map((f) => f.at);
  expect(Math.max(...at) - Math.min(...at), 'all show the same moment').toBeLessThan(0.3);
  expect([...asked].sort()).toEqual(['model-happywan', 'model-kling', 'model-ltx', 'model-wan']);
  await page.keyboard.press('Space');
  await expect(button).toHaveText('Play all 4 films');
  expect(await modelPlays(page)).toBe(0);
  expect(problems).toEqual([]);
});

test('the four models and the other films stop each other', async ({ page }) => {
  await open(page);
  const press = (selector: string) => page.locator(selector).first().evaluate((el: HTMLElement) => el.click());
  const steamPlays = () => page.locator('[data-steam] video').evaluateAll((all) => (all as HTMLVideoElement[]).filter((v) => !v.paused).length);
  const startModels = async () => {
    await showModels(page);
    await press('.shot-models button');
    await expect.poll(() => modelPlays(page)).toBe(4);
  };
  await play(page).click();
  await expect(play(page)).toHaveText('Pause the ad');
  await startModels();
  expect((await film(page)).plays).toBe(false);

  for (const other of ['.evening > .clip [data-clip-play]', '[data-steam] button', '[data-film] [data-play]']) {
    await press(other);
    await expect.poll(() => modelPlays(page), other).toBe(0);
    await expect(models(page).getByRole('button')).toHaveText('Play all 4 films');
    await startModels();
    expect(await steamPlays(), other).toBe(0);
    expect((await film(page)).plays, other).toBe(false);
  }
});

test('when one model film does not load, none plays and there is a message', async ({ page }) => {
  await page.route(/model-kling.*\.mp4/, (route) => route.abort());
  await open(page);
  await showModels(page);
  await models(page).getByRole('button').click();
  await expect(models(page).getByRole('status')).toHaveText('The films did not start. Press Play to try again.');
  expect(await modelPlays(page)).toBe(0);
});

test('the model comparison fits every width, also with the test data', async ({ page }, info) => {
  await open(page);
  for (const width of info.project.name === '390' ? [320, 390, 768] : [1023, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await loadAll(page);
    const seen = await models(page).evaluate((box) => {
      const tops = [...box.querySelectorAll('video')].map((v) => Math.round(v.getBoundingClientRect().top));
      return {
        out: [...box.querySelectorAll('*')].filter((el) => el.checkVisibility() && !el.closest('.sr') && (el.getBoundingClientRect().right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)).map((el) => `${el.tagName}.${el.className}`),
        rows: new Set(tops).size,
        small: [...box.querySelectorAll('a, button')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 43.99).map((el) => el.textContent),
      };
    });
    expect(seen, `${width}`).toEqual({ out: [], rows: width < 1024 ? 2 : 1, small: [] });
    await models(page).screenshot({ path: `${OUT}/shot-models-${width}.png` });
  }
  await page.goto(TEST_DATA);
  await expect(page.locator('.shot-models [data-model]')).toHaveCount(4);
});
