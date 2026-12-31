import { expect, test, type Page } from '@playwright/test';
import { OUT, watch } from './helpers';

const SETS = [['oil', 'Eucalyptus oil'], ['coffee', 'Ground coffee'], ['pitchers', 'Two pitchers'], ['lamp', 'Brass desk lamp']] as const;
const phone = () => test.info().project.name === '390';
const label = (page: Page, name: string) => page.locator('.benchmark .picker label', { hasText: name });

async function shows(page: Page, id: string) {
  for (const [other] of SETS) await expect(page.locator(`[data-set=${other}]`)).toBeVisible({ visible: other === id });
}
async function choose(page: Page, name: string) {
  if (phone()) await label(page, name).tap();
  else await label(page, name).click();
  await expect(page.locator('.benchmark').getByRole('radio', { name })).toBeChecked();
}
/** Waits until all six photos of the chosen product are there. */
const ready = (page: Page, id: string) =>
  expect.poll(() => page.locator(`[data-set=${id}] img`).evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth).length)).toBe(6);

async function open(page: Page) {
  await page.goto('/');
  await page.locator('.benchmark .picker').evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
}

// The shop photos are left out: Work, higher up the page, uses the same files, so a hidden one can come from memory.
test('a click or a tap changes the product, and its photos are downloaded only then', async ({ page }) => {
  const problems = watch(page);
  const asked = new Set<string>();
  page.on('request', (request) => asked.add(new URL(request.url()).pathname));
  await open(page);
  const files = await page.locator('.set').evaluateAll((sets) =>
    sets.map((set) => ({
      id: (set as HTMLElement).dataset.set!,
      pictures: [...set.querySelectorAll('.given figure:last-child picture, :scope > figure picture')].map((p) => p.innerHTML.match(/\/_astro\/[^\s",)]+/g) ?? []),
    })),
  );
  // How many pictures of each product were asked for: four models and the 3D scene.
  const downloaded = () => files.map(({ id, pictures }) => [id, pictures.filter((urls) => urls.some((url) => asked.has(url))).length]);
  expect(files.map(({ pictures }) => pictures.filter((urls) => urls.length).length)).toEqual([5, 5, 5, 5]);

  await shows(page, 'oil');
  for (const [i, [id, name]] of SETS.entries()) {
    if (i > 0) await choose(page, name);
    await shows(page, id);
    await ready(page, id);
    expect(downloaded(), `after choosing ${name}`).toEqual(SETS.map(([other], n) => [other, n <= i ? 5 : 0]));
  }
  await choose(page, SETS[0][1]);
  await shows(page, 'oil');
  expect(problems).toEqual([]);
});

for (const [id, name] of SETS) {
  test(`screenshot: ${name}`, async ({ page }) => {
    await open(page);
    await choose(page, name);
    await ready(page, id);
    await page.locator('.benchmark').screenshot({ path: `${OUT}/benchmark-${id}-${test.info().project.name}.png` });
  });
}

test('the arrow keys change the product and the focus is visible', async ({ page }) => {
  await open(page);
  await page.locator('.benchmark').getByRole('radio', { name: 'Eucalyptus oil' }).focus();
  // To the last one and back. Going round from the last to the first is left out: Chromium does it, WebKit does not.
  const steps = [
    ...SETS.slice(1).map((set) => ['ArrowRight', ...set] as const),
    ...SETS.slice(0, -1).reverse().map((set) => ['ArrowLeft', ...set] as const),
  ];
  for (const [key, id, name] of steps) {
    await page.keyboard.press(key);
    await expect(page.locator('.benchmark').getByRole('radio', { name })).toBeFocused();
    await expect(page.locator('.benchmark').getByRole('radio', { name })).toBeChecked();
    await shows(page, id);
    await expect(label(page, name)).toHaveCSS('outline-style', 'solid');
  }
});

test('it works without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto('/');
  await shows(page, 'oil');
  await label(page, 'Two pitchers').click();
  await shows(page, 'pitchers');
  await expect(page.locator('.benchmark table')).toBeVisible();
  await context.close();
});

test('layout of the photos and the table', async ({ page }) => {
  await open(page);
  for (const width of phone() ? [320, 390, 768] : [900, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const at = await page.locator('.benchmark').evaluate((section) => {
      const box = (el: Element) => el.getBoundingClientRect();
      const set = section.querySelector('[data-set=oil]')!;
      return {
        shots: [...set.querySelectorAll(':scope > figure img')].map(box),
        given: [...set.querySelectorAll('.given img')].map(box),
        labels: [...section.querySelectorAll('.picker label')].map(box),
        cells: [...section.querySelectorAll('tbody th, tbody td')].map((el) => ({ text: el.textContent, over: el.scrollWidth - el.clientWidth, right: box(el).right })),
        rows: [...section.querySelectorAll('tbody tr')].map((el) => getComputedStyle(el).display),
        wide: document.documentElement.scrollWidth,
      };
    });
    expect(new Set(at.shots.map((s) => Math.round(s.top))).size, `${width}: rows of photos`).toBe(width < 900 ? 2 : 1);
    for (const shot of at.shots) expect(Math.abs(shot.width - shot.height), `${width}: square`).toBeLessThan(1);
    for (const small of at.given) expect(small.width, `${width}: the two inputs are smaller`).toBeLessThan(at.shots[0]!.width * 0.6);
    for (const one of at.labels) expect(one.height, `${width}: room for a finger`).toBeGreaterThanOrEqual(43.99);
    for (const cell of at.cells) {
      expect(cell.over, `${width}: "${cell.text}" fits`).toBeLessThanOrEqual(1);
      expect(cell.right, `${width}: "${cell.text}"`).toBeLessThanOrEqual(width - (width < 900 ? 16 : 48) + 1);
    }
    expect(at.rows, `${width}`).toEqual(Array(4).fill(width < 1024 ? 'grid' : 'table-row'));
    expect(at.wide, `${width}: no sideways scroll`).toBeLessThanOrEqual(width);
  }
});
