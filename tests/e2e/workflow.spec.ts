import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { finger, TEST_DATA, watch } from './helpers';

const phone = () => test.info().project.name === '390';
const dialog = (page: Page) => page.getByRole('dialog', { name: 'The workflow at full size' });
const link = (page: Page) => page.locator('[data-enlarge]');

test.beforeEach(async ({ page }) => {
  await page.goto(TEST_DATA);
  await link(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
});

test('the picture is wide and lies on nothing else', async ({ page }) => {
  for (const width of phone() ? [320, 390, 768] : [900, 1024, 1180, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const at = await page.locator('.how').evaluate((how) => {
      const box = (selector: string) => how.querySelector(selector)!.getBoundingClientRect();
      return { shot: box('.slide'), text: box('.workflow'), before: box('.scenes'), graph: box('.graph'), next: box('.review') };
    });
    const side = width < 900 ? 16 : 48;
    if (width >= 1180 || width < 900) expect(at.shot.width, `${width}: whole width`).toBeGreaterThanOrEqual(width - 2 * side - 1);
    expect(at.text.top, `${width}: under step 3`).toBeGreaterThan(at.before.bottom);
    expect(at.text.top, `${width}: under the drawing`).toBeGreaterThan(at.graph.bottom);
    expect(at.next.top, `${width}: above step 5`).toBeGreaterThan(at.text.bottom);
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
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(2880);
  expect((await picture.boundingBox())!.width).toBe(2880);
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

test('the workflow downloads as JSON', async ({ page }) => {
  const waiting = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download the workflow (JSON)' }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe('sample-workflow.json');
  expect(JSON.parse(readFileSync(await download.path(), 'utf8'))).toHaveProperty('nodes');
});

test('a finger slides the picture sideways and still scrolls the page', async ({ page }) => {
  test.skip(!phone(), 'phone only');
  const move = await finger(page, '.slide');
  const at = () => page.locator('.slide').evaluate((el) => ({ left: el.scrollLeft, top: scrollY }));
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
  test('the link opens the picture itself', async ({ page, request }) => {
    const href = (await link(page).getAttribute('href'))!;
    const file = await request.get(new URL(href, TEST_DATA).href);
    expect(file.headers()['content-type']).toContain('image/webp');
  });
});
