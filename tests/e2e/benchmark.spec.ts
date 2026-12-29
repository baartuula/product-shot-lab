import { expect, test, type Page } from '@playwright/test';
import { OUT, watch } from './helpers';

const SETS = [['oil', 'Eucalyptus oil'], ['coffee', 'Ground coffee'], ['pitchers', 'Two pitchers'], ['lamp', 'Brass desk lamp']] as const;
const phone = () => test.info().project.name === '390';
const label = (page: Page, name: string) => page.locator('.picker label', { hasText: name });

async function shows(page: Page, id: string) {
  for (const [other] of SETS) await expect(page.locator(`[data-set=${other}]`)).toBeVisible({ visible: other === id });
}
/** Which sets have at least one loaded photo. */
const loaded = (page: Page) =>
  page.locator('.set').evaluateAll((sets) => sets.filter((s) => [...s.querySelectorAll('img')].some((i) => i.currentSrc && i.naturalWidth)).map((s) => (s as HTMLElement).dataset.set));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.locator('.picker').evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
});

test('a click or a tap changes the product, and its photos load only then', async ({ page }) => {
  const problems = watch(page);
  await shows(page, 'oil');
  await expect.poll(() => loaded(page)).toEqual(['oil']);
  for (const [i, [id, name]] of SETS.entries()) {
    if (phone()) await label(page, name).tap();
    else await label(page, name).click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
    await shows(page, id);
    await expect.poll(() => loaded(page)).toEqual(SETS.slice(0, i + 1).map(([done]) => done));
    await page.locator('.benchmark').screenshot({ path: `${OUT}/benchmark-${id}-${test.info().project.name}.png` });
  }
  expect(problems).toEqual([]);
});

test('the arrow keys change the product and the focus is visible', async ({ page }) => {
  await page.getByRole('radio', { name: 'Eucalyptus oil' }).focus();
  for (const [id, name] of [...SETS.slice(1), SETS[0]]) {
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name })).toBeFocused();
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
