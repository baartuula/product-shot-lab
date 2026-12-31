import { expect, test } from '@playwright/test';
import { introDone, loadAll, OUT, watch } from './helpers';

test('ad-pack: renders 3 formats, switches product/lang/cost, no overflow, screenshots', async ({ page }, info) => {
  const problems = watch(page);
  await page.goto('/');
  await introDone(page);
  await loadAll(page);

  const section = page.locator('#ad-pack');
  await section.scrollIntoViewIfNeeded();
  await expect(section).toBeVisible();

  // Wait for canvases to be drawn with real pixels (non-blank).
  await expect
    .poll(async () =>
      section.locator('canvas').evaluateAll((canvases) =>
        canvases.every((c) => {
          const ctx = (c as HTMLCanvasElement).getContext('2d');
          if (!ctx) return false;
          const data = ctx.getImageData(10, 10, 20, 20).data;
          return data.some((v) => v > 0);
        }),
      ),
    )
    .toBe(true);

  await expect(section.locator('[data-adpack-format]')).toHaveCount(3);
  await expect(section.locator('[data-angle-card]')).toHaveCount(3);
  await expect(section.locator('[data-cost-total-credits]')).toHaveText('0.00');

  // Switch cost mode to Cloud base and verify repo credit value for coffee (8.31).
  await section.getByText('Cloud base (repo)', { exact: true }).click();
  await expect(section.locator('[data-cost-total-credits]')).toHaveText('8.31');

  // Switch product to Eucalyptus oil and verify credit value (8.43).
  await section.getByText('Eucalyptus oil', { exact: true }).click();
  await expect(section.locator('[data-cost-total-credits]')).toHaveText('8.43');

  // Switch language to PL and verify copy updates.
  await section.getByText('PL', { exact: true }).click();
  await expect(section.locator('[data-angle-card="pain"] [data-angle-label]')).toHaveText('Kat 1 - Bol');

  // Switch back to Ground coffee + EN + Offline reuse for clean portfolio screenshot.
  await section.getByText('EN', { exact: true }).click();
  await section.getByText('Ground coffee', { exact: true }).click();
  await section.getByText('Offline reuse (0 cr)', { exact: true }).click();
  await expect(section.locator('[data-cost-total-credits]')).toHaveText('0.00');

  // Check layout bounds on desktop/mobile viewports.
  const width = info.project.name === '390' ? 390 : 1440;
  await page.setViewportSize({ width, height: 900 });
  const out = await section.evaluate((el) =>
    [...el.querySelectorAll('*')]
      .filter((node) => node.checkVisibility() && !node.closest('.sr'))
      .filter((node) => node.getBoundingClientRect().right > innerWidth + 1 || node.getBoundingClientRect().left < -1)
      .map((node) => `${node.tagName}.${node.className}`),
  );
  expect(out, `${width}: nothing sticks out`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}: no sideways scroll`).toBeLessThanOrEqual(width);

  await section.screenshot({ path: `${OUT}/ad-pack-${width}.png` });
  expect(problems).toEqual([]);
});
