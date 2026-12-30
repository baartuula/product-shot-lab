import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { finger, introDone, loadAll, watch } from './helpers';

const phone = () => test.info().project.name === '390';
const PHOTO = '[data-workflow]:not(.compact)';
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Full size: the lamp graph' });
const link = (page: Page) => page.locator(`${PHOTO} .slide [data-enlarge]`);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await link(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
});

test('the graphs are wide and lie on nothing else', async ({ page }) => {
  for (const width of phone() ? [320, 390, 768] : [900, 1024, 1180, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const at = await page.locator('.how').evaluate((how) => {
      const box = (selector: string) => how.querySelector(selector)!.getBoundingClientRect();
      const [photo, video] = [...how.querySelectorAll('[data-workflow]')].map((el) => el.getBoundingClientRect());
      const row = [...how.querySelectorAll('.details > div')].map((el) => el.getBoundingClientRect().top);
      return {
        photo, video, row, shot: box('.slide'), scenes: box('.scenes'), graph: box('.graph'),
        check: box('.step:nth-child(5) > :first-child'), checkEnd: box('.step:nth-child(5) > :last-child'),
        motion: box('.step:nth-child(6) > .step-main'), end: how.getBoundingClientRect(),
      };
    });
    const side = width < 900 ? 16 : 48;
    if (width >= 1180 || width < 900) expect(at.shot.width, `${width}: whole width`).toBeGreaterThanOrEqual(width - 2 * side - 1);
    expect(at.photo.top, `${width}: under step 3`).toBeGreaterThan(at.scenes.bottom);
    expect(at.photo.top, `${width}: under the drawing`).toBeGreaterThan(at.graph.bottom);
    expect(new Set(at.row.map(Math.round)).size, `${width}: close-ups in one row`).toBe(1);
    expect(at.check.top, `${width}: above step 5`).toBeGreaterThan(at.photo.bottom);
    expect(at.video.top, `${width}: under step 5`).toBeGreaterThan(at.checkEnd.bottom);
    expect(at.video.top, `${width}: under step 6`).toBeGreaterThan(at.motion.bottom);
    expect(at.video.bottom, `${width}: inside the section`).toBeLessThanOrEqual(at.end.bottom);
  }
});

// Step 3 once lay unseen over the left part of the graph and took every click there.
test('nothing lies over the links and the buttons of the steps', async ({ page }) => {
  for (const width of phone() ? [320, 390, 768] : [900, 1024, 1180, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const covered = await page.locator('.how a').evaluateAll((all) =>
      all.flatMap((el) => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const { left, top, right, bottom } = el.getBoundingClientRect();
        // On a phone the big graph is wider than the box it slides in. Only the part inside that box can be touched.
        const frame = el.closest('.slide')?.getBoundingClientRect() ?? { left: 0, right: innerWidth };
        const [from, to] = [Math.max(left, frame.left) + 4, Math.min(right, frame.right) - 4];
        return [from, (from + to) / 2, to].flatMap((x) => {
          const hit = document.elementFromPoint(x, (top + bottom) / 2);
          return el.contains(hit) ? [] : [`${el.textContent!.trim()} at ${Math.round(x)}: ${hit?.tagName}.${hit?.className}`];
        });
      }),
    );
    expect(covered, `width ${width}`).toEqual([]);
  }
});

test('click or Enter enlarges it, Escape or Close goes back to the same place', async ({ page }) => {
  const problems = watch(page);
  const closed = async (where: number) => {
    await expect(dialog(page)).toBeHidden();
    await expect(link(page)).toBeFocused();
    expect(Math.abs((await page.evaluate(() => scrollY)) - where)).toBeLessThan(2);
  };
  const place = await page.evaluate(() => scrollY);
  await link(page).click();
  await expect(dialog(page)).toBeVisible();
  const picture = dialog(page).getByRole('img');
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(4800);
  // Shown at two thirds of the file.
  expect((await picture.boundingBox())!.width).toBe(3200);
  await page.keyboard.press('Escape');
  await closed(place);

  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Tab');
  const area = dialog(page).getByRole('region');
  await expect(area).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => area.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await closed(place);
  expect(problems).toEqual([]);
});

test('a full-size picture loads only after its own link is opened', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await page.reload();
  await introDone(page);
  await loadAll(page);
  const links = page.locator('[data-enlarge]');
  const full = await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')!));
  // Five in the workflow steps, one in the quality gate.
  expect(new Set(full).size).toBe(6);
  const loaded = () => asked.filter((path) => full.includes(path));
  expect(loaded(), 'before opening').toEqual([]);
  for (const [i, href] of full.entries()) {
    await links.nth(i).click();
    const open = page.locator('dialog[open]');
    await expect(open).toHaveCount(1);
    await expect.poll(() => open.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
    expect(new URL(await open.locator('img').evaluate((img: HTMLImageElement) => img.currentSrc)).pathname).toBe(href);
    expect([...new Set(loaded())], `after opening ${i + 1}`).toEqual(full.slice(0, i + 1));
    await page.keyboard.press('Escape');
    await expect(links.nth(i)).toBeFocused();
  }
});

for (const [i, name] of ['product-photo-flux3.json', 'coffee-steam-wan22.json'].entries()) {
  test(`${name} downloads unchanged`, async ({ page }) => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download this graph (JSON)' }).nth(i).click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe(name);
    expect(readFileSync(await download.path(), 'utf8')).toBe(readFileSync(`src/assets/workflow/${name}`, 'utf8'));
  });
}

test('a finger slides the picture sideways and still scrolls the page', async ({ page }) => {
  test.skip(!phone(), 'phone only');
  const move = await finger(page, `${PHOTO} .slide`);
  const at = () => page.locator(`${PHOTO} .slide`).evaluate((el) => ({ left: el.scrollLeft, top: scrollY }));
  const start = await at();
  await move([300, 422], [100, 422], 20);
  await expect.poll(async () => (await at()).left).toBeGreaterThan(100);
  const slid = await at();
  expect(Math.abs(slid.top - start.top), 'the page stays').toBeLessThan(2);
  await expect(dialog(page)).toBeHidden();

  // A new finger, once the slide has come to rest.
  await expect.poll(async () => { const a = (await at()).left; await page.waitForTimeout(150); return (await at()).left - a; }).toBe(0);
  const rest = await at();
  await move([200, 500], [200, 200], 30);
  await expect.poll(async () => (await at()).top - rest.top).toBeGreaterThan(150);
  expect(Math.abs((await at()).left - rest.left), 'the picture stays').toBeLessThan(2);
  await expect(dialog(page)).toBeHidden();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the link opens the picture itself', async ({ page, request, baseURL }) => {
    const href = (await link(page).getAttribute('href'))!;
    const file = await request.get(new URL(href, baseURL).href);
    expect(file.headers()['content-type']).toContain('image/webp');
  });
});
