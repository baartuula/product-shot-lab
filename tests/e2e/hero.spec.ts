import { expect, test, type Page } from '@playwright/test';
import { headerContrast } from './contrast';
import { edge, finger, introDone, OUT, TEST_DATA } from './helpers';

const phone = () => test.info().project.name === '390';

test('the edge slides in from the left and stops in the middle of the bag', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'See how it works' })).toBeInViewport();
  await introDone(page);
  expect(await edge(page)).toEqual({ h: 445, k: 1 });
});

test('both photos stay aligned at every width', async ({ page }) => {
  await page.goto('/');
  await introDone(page);
  const sizes = phone() ? [320, 360, 375, 390, 430, 600, 768] : [1024, 1180, 1280, 1440, 1920, 2560];
  for (const width of sizes) {
    await page.setViewportSize({ width, height: phone() ? 844 : 900 });
    const [shop, ad, title, pic] = await Promise.all(
      ['.shop', '.ad', 'h1', '.pic'].map(async (s) => (await page.locator(s).last().boundingBox())!),
    );
    expect(Math.abs(shop!.x - ad!.x), `${width}: left`).toBeLessThan(0.6);
    expect(Math.abs(shop!.y - ad!.y), `${width}: top`).toBeLessThan(0.6);
    expect(Math.abs(shop!.height - ad!.height), `${width}: height`).toBeLessThan(0.6);
    expect(Math.abs(shop!.width * 0.625 - ad!.width), `${width}: scale`).toBeLessThan(0.6);
    expect(title!.x + title!.width, `${width}: headline fits`).toBeLessThanOrEqual(width);
    if (phone()) {
      expect(title!.y, `${width}: headline below the photo`).toBeGreaterThanOrEqual(pic!.y + pic!.height);
      const line = await page.locator('h1').evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
      expect(Math.round(title!.height / line), `${width}: lines of the headline`).toBe(2);
    }
    await expect(page.locator('.hero-text .button'), `${width}: button on the first screen`).toBeInViewport({ ratio: 1 });
  }
});

test('the button fits on a phone screen shortened by the bars of the browser', async ({ page }) => {
  test.skip(!phone(), 'phone only');
  await page.setViewportSize({ width: 390, height: 660 });
  await page.goto('/');
  await introDone(page);
  const button = page.locator('.hero-text .button');
  await expect(button).toBeInViewport({ ratio: 1 });
  const [lead, link, by, spec] = await Promise.all(
    ['.lead', '.button', '.by', '.spec'].map(async (s) => (await page.locator(`.hero-text ${s}`).boundingBox())!),
  );
  expect(link!.y).toBeGreaterThanOrEqual(lead!.y + lead!.height);
  expect(by!.y).toBeGreaterThanOrEqual(link!.y + link!.height);
  expect(spec!.y).toBeGreaterThanOrEqual(by!.y + by!.height);
  await expect(page.locator('.by')).toBeVisible();
  await expect(page.locator('.spec')).toBeVisible();
  await page.screenshot({ path: `${OUT}/hero-660.png` });
});

test('the header stays readable wherever the edge stands', async ({ page }) => {
  await page.goto('/');
  await introDone(page);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Product Shot Lab' })).toHaveCount(1);
  const sizes = phone()
    ? [[390, 844], [320, 568], [360, 640], [430, 932], [768, 1024], [844, 390]]
    : [[1440, 900], [1024, 768], [1679, 1050], [1680, 1050], [1920, 1080]];
  for (const [width, height] of sizes as [number, number][]) {
    await page.setViewportSize({ width, height });
    // The copies lie exactly under the real words.
    const [real, dark, white] = await Promise.all(
      ['.bar .logo', '.bar-copy.dark .logo', '.bar-copy.light .logo'].map(async (s) => (await page.locator(s).boundingBox())!),
    );
    for (const copy of [dark!, white!]) {
      expect(Math.abs(copy.x - real!.x), `${width}: words side by side`).toBeLessThan(0.6);
      expect(Math.abs(copy.y + copy.height / 2 - real!.y - real!.height / 2), `${width}: words one above the other`).toBeLessThan(0.6);
    }
    const start = await page.locator('.hero-in').evaluate(
      (el) => ((el.getBoundingClientRect().left - el.querySelector('.stage')!.getBoundingClientRect().left) * 1440) / el.querySelector<HTMLElement>('.stage')!.offsetWidth,
    );
    let all = 0;
    for (const at of [
      { h: start - 254.5, k: 1 }, // the first frame of the intro
      { h: start - 150, k: 1 },
      { h: start - 40, k: 1 },
      { h: start + 110, k: 0.5 },
      { h: 445, k: 1 },
      { h: 620, k: 0.5 },
      { h: 794, k: 0 }, // the right end
    ]) {
      await page.locator('.hero-in').evaluate((el, { h, k }) => {
        el.style.setProperty('--h', String(h));
        el.style.setProperty('--k', String(k));
      }, at);
      const { lowest, letters } = await headerContrast(page, at);
      all ||= letters;
      expect(letters, `${width}x${height}, h ${at.h}: the words are there`).toBeGreaterThan(Math.max(100, 0.6 * all));
      expect(lowest, `${width}x${height}, h ${at.h}: contrast`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('keyboard moves the edge', async ({ page }) => {
  await page.goto('/');
  await introDone(page);
  const slider = page.getByRole('slider', { name: 'Compare the shop photo and the ad shot' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  expect((await edge(page)).h).toBeGreaterThan(445);
  await expect(slider).toHaveAttribute('aria-valuetext', '52% ad shot');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  expect((await edge(page)).h).toBeLessThan(445);

  await page.keyboard.press('End');
  expect(await edge(page)).toEqual({ h: 794, k: 0 });
  await expect(slider).toHaveAttribute('aria-valuetext', '100% ad shot');
  if (!phone()) {
    // Vertical, behind the bag and before the headline.
    const shop = (await page.locator('.shop').last().boundingBox())!;
    const title = (await page.locator('h1').boundingBox())!;
    expect(shop.x + (shop.width * 794) / 1440).toBeLessThan(title.x);
  }
  await page.keyboard.press('Home');
  expect((await edge(page)).k).toBe(0);
  await expect(slider).toHaveAttribute('aria-valuetext', '0% ad shot');
  const outline = await page.locator('.handle').evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe('solid');
});

test('the logo takes no more room from the photo than a finger needs', async ({ page }) => {
  await page.goto('/');
  await introDone(page);
  const box = (await page.locator('.bar .logo').boundingBox())!;
  expect(box.height).toBeLessThan(48);
  const at = (x: number, y: number) => page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.className, [x, y]);
  expect(await at(box.x + 10, box.y + box.height / 2)).toBe('logo');
  expect(await at(box.x + 10, box.y + box.height + 3)).toBe('grab');
  expect(await at(box.x + box.width + 3, box.y + box.height / 2)).toBe('grab');
});

test('less motion asked for during the intro stops it in the middle', async ({ page }) => {
  // The animation gets no frames, so only the change of the setting can end it.
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/intro/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).not.toHaveClass(/intro/);
  expect(await edge(page)).toEqual({ h: 445, k: 1 });
});

test('mouse drags the edge', async ({ page }) => {
  test.skip(phone(), 'touch is tested on the phone');
  await page.goto('/');
  await introDone(page);
  const box = (await page.locator('.handle').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 150, y, { steps: 6 });
  await page.mouse.up();
  expect((await edge(page)).h).toBeCloseTo(595, 0);
  const moved = (await page.locator('.handle').boundingBox())!;
  expect(moved.x - box.x).toBeCloseTo(150, 0);
  await page.mouse.move(x, y);
  expect((await edge(page)).h).toBeCloseTo(595, 0);
});

/** Moves a finger up the photo by 370 px. The browser has to take the gesture over and scroll. */
async function scrollsByFinger(page: Page, move: Awaited<ReturnType<typeof finger>>) {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'scroll', 'scrollend']) {
      document.addEventListener(type, () => seen.push(`${type} ${Math.round(scrollY)}`), { capture: true, passive: true });
    }
  });
  const before = await edge(page);
  await move([300, 430], [300, 60], 37);
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  // The page learns about the last step one frame later.
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 5000, message: `scrolled; ${(await seen()).join(', ')}` }).toBeGreaterThan(200);
  const events = (await seen()).map((entry) => entry.split(' ')[0]);
  expect(events, 'the browser takes the gesture over').toContain('pointercancel');
  expect(events, 'the page does not get the gesture back').not.toContain('pointerup');
  expect(Math.abs((await edge(page)).h - before.h), 'the edge stays').toBeLessThan(15);
}

test('a finger drags the edge sideways and still scrolls the page', async ({ page }) => {
  test.skip(!phone(), 'phone only');
  await page.goto('/');
  await introDone(page);
  const move = await finger(page, '.grab');
  await move([200, 300], [100, 300], 10);
  expect((await edge(page)).h).toBeLessThan(400);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await scrollsByFinger(page, move);
});

test('a finger scrolls the page from the photo without touching the edge first', async ({ page }) => {
  test.skip(!phone(), 'phone only');
  await page.goto('/');
  await introDone(page);
  await scrollsByFinger(page, await finger(page, '.grab'));
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('the edge stands in the middle from the start', async ({ page }) => {
    await page.goto('/', { waitUntil: 'commit' });
    await page.locator('.handle').waitFor();
    expect(await edge(page)).toEqual({ h: 445, k: 1 });
    await expect(page.locator('html')).not.toHaveClass(/intro/);
    expect((await headerContrast(page, { h: 445, k: 1 })).lowest).toBeGreaterThanOrEqual(4.5);
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the page is complete and the edge stands in the middle', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.handle')).toBeHidden();
    await expect(page.locator('.grab')).toBeHidden();
    const file = page.getByRole('link', { name: 'Watch the Ground coffee film (MP4)' });
    await expect(file).toHaveAttribute('href', /\.mp4$/);
    expect((await file.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('.ad')).toBeVisible();
    expect(await page.locator('.hero-in').getAttribute('style')).toBeNull();
    expect((await headerContrast(page, { h: 445, k: 1 })).lowest).toBeGreaterThanOrEqual(4.5);
    await page.goto(TEST_DATA);
    await expect(page.locator('.film-buttons').first()).toBeHidden();
    await expect(page.locator('[data-film] video').first()).toBeVisible();
    await expect(page.locator('[data-film] video').first()).toHaveAttribute('poster', /\.webp$/);
    await expect(page.getByText('Sample film one.')).toBeAttached();
  });
});
