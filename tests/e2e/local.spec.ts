import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { finger, introDone, OUT, watch } from './helpers';

const PAIRS = [['coffee', 'Ground coffee'], ['oil', 'Eucalyptus oil'], ['pitchers', 'Two pitchers'], ['lamp', 'Brass desk lamp']] as const;
const phone = () => test.info().project.name === '390';
const section = (page: Page) => page.locator('#local');
const pair = (page: Page, id: string) => page.locator(`[data-pair=${id}]`);
const at = (page: Page, id: string) => pair(page, id).evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--at')));

async function open(page: Page) {
  await page.goto('/');
  await introDone(page);
  await page.locator('.local-box').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
}
async function choose(page: Page, name: string) {
  const label = page.locator('.local-picker label', { hasText: name });
  if (phone()) await label.tap();
  else await label.click();
  await expect(section(page).getByRole('radio', { name })).toBeChecked();
}
const ready = (page: Page, id: string) =>
  expect.poll(() => pair(page, id).locator('img').evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth).length)).toBe(2);

test('the arrow keys move the edge', async ({ page }) => {
  await open(page);
  const slider = page.getByRole('slider', { name: 'Compare cloud and MacBook: Ground coffee' });
  await slider.focus();
  await expect(page.locator('[data-pair=coffee] .local-knob')).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '52% cloud, 48% MacBook');
  expect(await at(page, 'coffee')).toBe(52);
  await page.keyboard.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', '0% cloud, 100% MacBook');
  await page.keyboard.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', '100% cloud, 0% MacBook');
  for (const label of ['Cloud', 'MacBook']) await expect(pair(page, 'coffee').getByText(label, { exact: true })).toBeVisible();
});

test('a mouse or a finger drags the edge', async ({ page }) => {
  await open(page);
  await ready(page, 'coffee');
  const box = (await pair(page, 'coffee').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 3];
  if (phone()) {
    const move = await finger(page, '.local-pull');
    await move([x, y], [x - 100, y], 10);
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 100, y, { steps: 6 });
    await page.mouse.up();
  }
  expect(Math.abs((await at(page, 'coffee')) - (50 - (100 / box.width) * 100))).toBeLessThan(5);
});

test('a finger still scrolls the page from the photo', async ({ page }) => {
  test.skip(!phone(), 'phone only');
  await open(page);
  await ready(page, 'coffee');
  const box = (await pair(page, 'coffee').boundingBox())!;
  const before = await page.evaluate(() => scrollY);
  const move = await finger(page, '.local-pull');
  await move([box.x + 250, box.y + 280], [box.x + 250, box.y + 30], 25);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 100);
  expect(Math.abs((await at(page, 'coffee')) - 50), 'the edge stays').toBeLessThan(8);
});

test('the photos of a product are downloaded only after it is chosen, and the page does not jump', async ({ page }) => {
  const problems = watch(page);
  const asked = new Set<string>();
  page.on('request', (request) => asked.add(new URL(request.url()).pathname));
  await open(page);
  // The thumbnails use files of their own width, so they are not counted.
  const files = await page.locator('.local-pair').evaluateAll((all) =>
    all.map((el) => [...el.querySelectorAll('picture')].map((p) => p.innerHTML.match(/\/_astro\/[^\s",)]+/g) ?? [])),
  );
  const downloaded = () => files.map((pictures) => pictures.filter((urls) => urls.some((url) => asked.has(url))).length);
  const place = () => page.locator('.local').evaluate((el) => {
    const box = el.querySelector('.local-box')!.getBoundingClientRect();
    return [el.getBoundingClientRect().height, box.width, box.height].map(Math.round);
  });
  const start = await place();
  for (const [i, [id, name]] of PAIRS.entries()) {
    if (i > 0) await choose(page, name);
    for (const [other] of PAIRS) await expect(pair(page, other)).toBeVisible({ visible: other === id });
    await ready(page, id);
    expect(downloaded(), `after choosing ${name}`).toEqual(PAIRS.map((_, n) => (n <= i ? 2 : 0)));
    expect(await place(), name).toEqual(start);
  }
  expect(problems).toEqual([]);
});

test('the arrow keys choose a product and the focus is visible', async ({ page }, info) => {
  await open(page);
  await section(page).getByRole('radio', { name: 'Ground coffee' }).focus();
  for (const [id, name] of PAIRS.slice(1)) {
    await page.keyboard.press('ArrowRight');
    await expect(section(page).getByRole('radio', { name })).toBeFocused();
    await expect(pair(page, id)).toBeVisible();
    // For the report: which part of `label:has(:focus-visible)` a browser misses. Checks nothing.
    const matches = await section(page).getByRole('radio', { name }).evaluate((el) => {
      const label = el.closest('label')!;
      return { input: el.matches(':focus-visible'), has: label.matches(':has(:focus-visible)'), within: label.matches(':focus-within') };
    });
    info.annotations.push({ type: 'focus', description: `${name}: ${JSON.stringify(matches)}` });
    await expect(page.locator('.local-picker label', { hasText: name })).toHaveCSS('outline-style', 'solid');
    // The frame is drawn inside the label, so it cannot cover the next thumbnail.
    await expect(page.locator('.local-picker label', { hasText: name })).toHaveCSS('outline-offset', '-3px');
  }
  // A mouse or a finger chooses without the frame.
  await choose(page, 'Ground coffee');
  await expect(page.locator('.local-picker label', { hasText: 'Ground coffee' })).toHaveCSS('outline-style', 'none');
});

test('both photos cover each other, nothing sticks out', async ({ page }) => {
  await open(page);
  for (const width of phone() ? [320, 390, 768] : [900, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [id, name] of PAIRS) {
      await choose(page, name);
      const seen = await section(page).evaluate((el, id) => {
        const box = (e: Element) => e.getBoundingClientRect();
        const [cloud, mac] = [...el.querySelectorAll(`[data-pair=${id}] img`)].map(box);
        return {
          apart: Math.max(...(['left', 'top', 'width', 'height'] as const).map((k) => Math.abs(cloud![k] - mac![k]))),
          over: mac!.height - box(el.querySelector('.local-box')!).height,
          labels: [...el.querySelectorAll('.local-picker label')].map((l) => Math.min(box(l).width, box(l).height)),
          knob: box(el.querySelector(`[data-pair=${id}] .local-knob`)!).width,
          out: [...el.querySelectorAll('*')].filter((e) => !e.closest('svg, .sr') && e.getClientRects().length && (box(e).right > innerWidth + 1 || box(e).left < -1)).length,
          wide: document.documentElement.scrollWidth,
        };
      }, id);
      expect(seen.apart, `${width} ${name}: aligned`).toBeLessThan(0.6);
      expect(seen.over, `${width} ${name}: fits the square`).toBeLessThan(2);
      expect(Math.min(...seen.labels, seen.knob), `${width}: room for a finger`).toBeGreaterThanOrEqual(43.99);
      expect(seen.out, `${width} ${name}: nothing sticks out`).toBe(0);
      expect(seen.wide, `${width}: no sideways scroll`).toBeLessThanOrEqual(width);
    }
  }
});

test('the notes stand under the table only where they fit beside the photo', async ({ page }) => {
  test.skip(phone(), 'wide screens only');
  await open(page);
  for (const width of [900, 1024, 1359, 1360, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const [box, facts, notes] = await Promise.all(['.local-box', '.local-facts', '.local-notes'].map(async (s) => (await page.locator(s).boundingBox())!));
    expect(notes!.y, `${width}: after the table`).toBeGreaterThanOrEqual(facts!.y + facts!.height);
    if (width >= 1360) {
      expect(notes!.x, `${width}: beside the photo`).toBeGreaterThan(box!.x + box!.width);
      const end = await page.locator('.local-notes li').last().evaluate((el) => el.getBoundingClientRect().bottom + scrollY);
      const photo = await page.locator('.local-box').evaluate((el) => el.getBoundingClientRect().bottom + scrollY);
      expect(end, `${width}: not below the photo`).toBeLessThanOrEqual(photo);
    } else {
      expect(notes!.y, `${width}: below the photo`).toBeGreaterThanOrEqual(box!.y + box!.height);
    }
  }
});

test('without JavaScript both photos stand side by side', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto('/');
  const [cloud, mac] = await Promise.all(['cloud', 'mac'].map(async (s) => (await page.locator(`[data-pair=coffee] .local-${s} img`).boundingBox())!));
  expect(mac!.x).toBeGreaterThanOrEqual(cloud!.x + cloud!.width);
  expect(Math.abs(mac!.y - cloud!.y)).toBeLessThan(1);
  await expect(page.locator('[data-pair=coffee] .local-knob')).toBeHidden();
  await context.close();
});

test('axe finds no problems in the section', async ({ page }) => {
  await open(page);
  await ready(page, 'coffee');
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
  const found = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (where: string) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } };
    return (await axe.run('#local')).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`);
  });
  expect(found).toEqual([]);
});

test('screenshot of the section', async ({ page }) => {
  await open(page);
  await ready(page, 'coffee');
  await section(page).screenshot({ path: `${OUT}/local-${test.info().project.name}.png` });
  await choose(page, 'Eucalyptus oil');
  await ready(page, 'oil');
  await section(page).screenshot({ path: `${OUT}/local-oil-${test.info().project.name}.png` });
});
