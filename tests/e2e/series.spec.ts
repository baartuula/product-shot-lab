import { expect, test, type Page } from '@playwright/test';
import { introDone, OUT, watch } from './helpers';

const phone = () => test.info().project.name === '390';
const widths = () => (phone() ? [320, 390, 768] : [1024, 1440]);

/** Scrolls through the section, so that all its photos load. */
async function loadSeries(page: Page) {
  const photos = page.locator('.series img');
  for (let i = 0; i < (await photos.count()); i += 1) {
    await photos.nth(i).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(() => photos.nth(i).evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true);
  }
}

test('the photos of the series are downloaded only near the section', async ({ page }) => {
  const problems = watch(page);
  const asked = new Set<string>();
  page.on('request', (request) => asked.add(new URL(request.url()).pathname));
  await page.goto('/');
  await introDone(page);
  await page.waitForLoadState('networkidle');
  const photos = await page.locator('.series picture').evaluateAll((all) => all.map((p) => p.innerHTML.match(/\/_astro\/[^\s",)]+/g) ?? []));
  const downloaded = () => photos.filter((urls) => urls.some((url) => asked.has(url))).length;
  expect(photos.length).toBe(24);
  expect(downloaded(), 'at the top of the page').toBe(0);
  await loadSeries(page);
  expect(downloaded(), 'after scrolling through the section').toBe(24);
  expect(problems).toEqual([]);
});

test('layout of the series', async ({ page }) => {
  await page.goto('/');
  for (const width of widths()) {
    await page.setViewportSize({ width, height: 900 });
    await loadSeries(page);
    const at = await page.locator('.series').evaluate((section) => {
      const box = (el: Element) => el.getBoundingClientRect();
      const all = (selector: string) => [...section.querySelectorAll(selector)].map(box);
      return {
        cards: all('.card'),
        score: all('.score dd'),
        command: section.querySelector('.command')!.scrollWidth - section.querySelector('.command')!.clientWidth,
        zooms: [...section.querySelectorAll('.zooms')].map((el) => ({ strip: el.classList.contains('strip'), photos: [...el.querySelectorAll('img')].map(box), width: box(el).width })),
        shots: [...section.querySelectorAll('.shots')].map((el) => [...el.querySelectorAll('img')].map(box)),
        out: [...section.querySelectorAll('*')].filter((el) => box(el).right > innerWidth + 1 || box(el).left < -1).map((el) => `${el.tagName}.${el.className}`),
        wide: document.documentElement.scrollWidth,
      };
    });
    expect(at.out, `${width}: nothing sticks out`).toEqual([]);
    expect(at.wide, `${width}: no sideways scroll`).toBeLessThanOrEqual(width);
    expect(at.command, `${width}: the command fits`).toBeLessThanOrEqual(0);
    expect(at.cards.length).toBe(6);
    expect(new Set(at.cards.map((c) => Math.round(c.left))).size, `${width}: columns`).toBe(width >= 1200 ? 3 : width >= 700 ? 2 : 1);
    expect(Math.abs(at.score[0]!.top - at.score[1]!.top), `${width}: the two numbers side by side`).toBeLessThan(1);
    expect(at.score[1]!.left, `${width}: the two numbers apart`).toBeGreaterThan(at.score[0]!.right);
    expect(at.shots.map((s) => s.length)).toEqual([2, 3, 3, 3, 3, 2]);
    for (const shots of at.shots) {
      expect(new Set(shots.map((s) => Math.round(s.top))).size, `${width}: one row of photos`).toBe(1);
      for (const shot of shots) expect(Math.abs(shot.width - shot.height), `${width}: square`).toBeLessThan(1);
    }
    expect(at.zooms.length).toBe(4);
    for (const { strip, photos, width: room } of at.zooms) {
      // A long detail takes the whole card, so that the small print can be read.
      if (strip) expect(Math.abs(photos[0]!.width - room), `${width}: wide detail`).toBeLessThan(1);
      else expect(Math.abs(photos[0]!.top - photos[1]!.top), `${width}: details side by side`).toBeLessThan(1);
    }
  }
});

test('screenshots of the series', async ({ page }) => {
  await page.goto('/');
  for (const width of widths()) {
    await page.setViewportSize({ width, height: 900 });
    await loadSeries(page);
    await page.locator('.series').screenshot({ path: `${OUT}/series-${width}.png` });
  }
});
