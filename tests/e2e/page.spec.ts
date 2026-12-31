import { expect, test } from '@playwright/test';
import { introDone, loadAll, OUT, TEST_DATA, watch } from './helpers';

const LINKS = ['Work', 'How it works', 'Numbers', 'Try-on', 'Quality gate', 'Ad pack', 'About'];

for (const [name, url] of [['strona', '/'], ['strona-probna', TEST_DATA]] as const) {
  test(`${name}: no errors, no sideways scroll, screenshots`, async ({ page }, info) => {
    const problems = watch(page);
    await page.goto(url);
    await introDone(page);
    if (name === 'strona') await page.screenshot({ path: `${OUT}/hero-${info.project.name}.png` });
    await loadAll(page);
    const empty = await page.evaluate(() => [...document.images].filter((i) => i.checkVisibility() && !i.naturalWidth).map((i) => i.alt));
    expect(empty).toEqual([]);
    await page.screenshot({ path: `${OUT}/${name}-${info.project.name}.png`, fullPage: true });

    for (const width of info.project.name === '390' ? [320, 390, 600, 768] : [900, 1024, 1180, 1200, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // body clips, so look for boxes that stick out instead of a scrollbar.
      const out = await page.evaluate(() =>
        [...document.querySelectorAll('main *, .hero-text *, .bar *, .footer *')]
          .filter((el) => !el.closest('svg, .sr') && !el.parentElement!.closest('.slide') && el.getClientRects().length)
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)
          .map((el) => `${el.tagName}.${el.className}`),
      );
      expect(out, `width ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `width ${width}`).toBeLessThanOrEqual(width);
    }
    expect(problems).toEqual([]);
  });
}

for (const [name, url] of [['strona', '/'], ['strona-probna', TEST_DATA]] as const) {
  test(`${name}: every link and button has room for a finger`, async ({ page }, info) => {
    await page.goto(url);
    await introDone(page);
    const targets = () =>
      page.locator('a, summary, button').evaluateAll((all) =>
        all.filter((el) => el.checkVisibility()).map((el) => {
          const { left, top, right, bottom } = el.getBoundingClientRect();
          return { name: el.textContent!.trim().replace(/\s+/g, ' '), left, top: top + scrollY, right, bottom: bottom + scrollY };
        }),
      );
    const check = async (where: string, all: Awaited<ReturnType<typeof targets>>) => {
      expect(all.length, where).toBeGreaterThan(8);
      for (const t of all) {
        expect(t.right - t.left, `${where}: width of "${t.name}"`).toBeGreaterThanOrEqual(43.99);
        expect(t.bottom - t.top, `${where}: height of "${t.name}"`).toBeGreaterThanOrEqual(43.99);
      }
    };
    for (const width of info.project.name === '390' ? [390, 320, 768] : [1440, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      const all = await targets();
      await check(`${width}`, all);
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const apart = a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
          expect(apart, `${width}: "${a.name}" and "${b.name}" do not overlap`).toBe(true);
        }
      }
      if (info.project.name !== '390') continue;
      await page.getByText('Menu', { exact: true }).last().click();
      await expect(page.locator('.nav-small nav')).toBeVisible();
      await check(`${width}, open menu`, await targets());
      await page.keyboard.press('Escape');
      await expect(page.locator('.nav-small nav')).toBeHidden();
    }
  });

  test(`${name}: text in Work keeps the margin of the page`, async ({ page }, info) => {
    await page.goto(url);
    for (const width of info.project.name === '390' ? [320, 390, 600, 899] : [900, 1024, 1180, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      const side = width < 900 ? 16 : 48;
      const lines = await page.locator('.work').evaluate((work) =>
        [...work.querySelectorAll('h2, .caption h3, .caption p, .film-note')].map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const box = range.getBoundingClientRect();
          return { text: el.textContent!.slice(0, 30), left: box.left, right: box.right, first: el.matches('h2, .row:not(.flip, .row-solo) > .product:first-child .caption *') };
        }),
      );
      for (const line of lines) {
        expect(line.left, `${width}: ${line.text}`).toBeGreaterThanOrEqual(side - 1);
        expect(line.right, `${width}: ${line.text}`).toBeLessThanOrEqual(width - side + 1);
        if (line.first) expect(line.left, `${width}: ${line.text} in line with the heading`).toBeLessThan(side + 3);
      }
    }
  });
}

for (const [name, url] of [['strona', '/'], ['strona-probna', TEST_DATA]] as const) {
  test(`${name}: rows with a film are balanced`, async ({ page }, info) => {
    test.skip(info.project.name === '390', 'one column on the phone');
    await page.goto(url);
    for (const width of [900, 1199, 1200, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const rows = await page.locator('.row-film').evaluateAll((all) =>
        all.map((row) => {
          const box = (selector: string) => row.querySelector(selector)!.getBoundingClientRect();
          return { name: row.querySelector('h3')!.textContent, ad: box('.ad-shot'), film: box('.film'), text: box('.caption'), note: box('.film-note') };
        }),
      );
      expect(rows.length).toBeGreaterThan(2);
      for (const { name, ad, film, text, note } of rows) {
        const where = `${width}, ${name}`;
        expect(Math.abs(ad.height - film.height), `${where}: photo and film are equally high`).toBeLessThan(2);
        expect(Math.min(text.width, note.width), `${where}: room for the text`).toBeGreaterThan(200);
        if (width >= 1200) expect(film.height / rows[0]!.film.height, `${where}: as high as the first row`).toBeGreaterThan(0.9);
        if (width >= 1200) expect(film.height / rows[0]!.film.height, `${where}: as high as the first row`).toBeLessThan(1.1);
      }
    }
  });
}

test('menu links lead to their sections', async ({ page }, info) => {
  await page.goto('/');
  await introDone(page);
  for (const name of LINKS) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    if (info.project.name === '390') await page.getByText('Menu', { exact: true }).last().click();
    // The wide header has room for this link from 1680 px.
    else await page.setViewportSize(name === 'Ad pack' ? { width: 1680, height: 1050 } : { width: 1440, height: 900 });
    const link = page.getByRole('navigation').getByRole('link', { name, exact: true });
    const target = (await link.getAttribute('href'))!;
    await link.click();
    await expect.poll(() => page.locator(target).evaluate((el) => Math.abs(el.getBoundingClientRect().top)), { timeout: 5000 })
      .toBeLessThan(name === 'About' ? 900 : 5);
    await expect(page.locator(target)).toBeInViewport();
    if (info.project.name === '390') await expect(page.locator('.nav-small')).not.toHaveAttribute('open');
  }
});

test('the page is hidden from search engines', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  expect(await (await request.get('/robots.txt')).text()).toMatch(/Disallow: \/\s*$/);
});
