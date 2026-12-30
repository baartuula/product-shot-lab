import { expect, test } from '@playwright/test';
import { loadAll, OUT } from './helpers';

for (const [id, photos] of [['try-on', 31], ['quality-gate', 9]] as const) {
  test(`${id}: layout and screenshots`, async ({ page }, info) => {
    await page.goto('/');
    for (const width of info.project.name === '390' ? [320, 390, 768] : [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await loadAll(page);
      const at = await page.locator(`#${id}`).evaluate((section) => ({
        loaded: [...section.querySelectorAll('img')].filter((img) => img.checkVisibility() && img.naturalWidth > 0).length,
        out: [...section.querySelectorAll('*')].filter((el) => el.checkVisibility() && !el.closest('.sr') && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)).map((el) => `${el.tagName}.${el.className}`),
        wide: document.documentElement.scrollWidth,
      }));
      expect(at.loaded, `${width}: photos`).toBe(photos);
      expect(at.out, `${width}: nothing sticks out`).toEqual([]);
      expect(at.wide, `${width}: no sideways scroll`).toBeLessThanOrEqual(width);
      await page.locator(`#${id}`).screenshot({ path: `${OUT}/${id}-${width}.png` });
    }
  });
}
