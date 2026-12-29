import { expect, test } from '@playwright/test';
import { introDone, loadAll, OUT, TEST_DATA, watch } from './helpers';

const LINKS = ['Work', 'How it works', 'Numbers', 'Contact'];

for (const [name, url] of [['strona', '/'], ['strona-probna', TEST_DATA]] as const) {
  test(`${name}: no errors, no sideways scroll, screenshots`, async ({ page }, info) => {
    const problems = watch(page);
    await page.goto(url);
    await introDone(page);
    if (name === 'strona') await page.screenshot({ path: `${OUT}/hero-${info.project.name}.png` });
    await loadAll(page);
    const empty = await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.alt));
    expect(empty).toEqual([]);
    await page.screenshot({ path: `${OUT}/${name}-${info.project.name}.png`, fullPage: true });

    for (const width of info.project.name === '390' ? [320, 390, 600, 768] : [900, 1024, 1180, 1200, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // body clips, so look for boxes that stick out instead of a scrollbar.
      const out = await page.evaluate(() =>
        [...document.querySelectorAll('main *, .hero-text *, .bar *, .footer *')]
          .filter((el) => !el.closest('svg, .sr') && el.getClientRects().length)
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)
          .map((el) => `${el.tagName}.${el.className}`),
      );
      expect(out, `width ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `width ${width}`).toBeLessThanOrEqual(width);
    }
    expect(problems).toEqual([]);
  });
}

test('menu links lead to their sections', async ({ page }, info) => {
  await page.goto('/');
  await introDone(page);
  for (const name of LINKS) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    if (info.project.name === '390') await page.getByText('Menu', { exact: true }).last().click();
    const link = page.getByRole('navigation').getByRole('link', { name, exact: true });
    const target = (await link.getAttribute('href'))!;
    await link.click();
    await expect.poll(() => page.locator(target).evaluate((el) => Math.abs(el.getBoundingClientRect().top)), { timeout: 5000 })
      .toBeLessThan(name === 'Contact' ? 900 : 5);
    await expect(page.locator(target)).toBeInViewport();
    if (info.project.name === '390') await expect(page.locator('.nav-small')).not.toHaveAttribute('open');
  }
});

test('the page is hidden from search engines', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  expect(await (await request.get('/robots.txt')).text()).toMatch(/Disallow: \/\s*$/);
});
