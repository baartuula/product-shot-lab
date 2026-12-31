// Układ wyboru formatu i języka w WebKit (silnik Safari): podpis nad przyciskami, przyciski w jednym rzędzie.
// Do tego zrzuty odtwarzacza i porównania modeli. Uruchamia go scripts/evening-mac.sh.
//   BASE_URL=http://... WYNIKI=folder node scripts/evening-webkit.mjs
// Brak WebKit: npx playwright install webkit
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { webkit } from '@playwright/test';

const { BASE_URL, WYNIKI = 'wyniki' } = process.env;
if (!BASE_URL) throw new Error('Brak BASE_URL');
mkdirSync(WYNIKI, { recursive: true });
const views = {
  390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 } },
};
const browser = await webkit.launch();
try {
  for (const [width, options] of Object.entries(views)) {
    const page = await browser.newPage(options);
    await page.goto(BASE_URL);
    for (const [name, selector] of [['odtwarzacz', '.evening > .clip'], ['modele', '.shot-models']]) {
      const box = page.locator(selector);
      await box.scrollIntoViewIfNeeded();
      await page.waitForLoadState('networkidle');
      await box.screenshot({ path: join(WYNIKI, `webkit-${width}-${name}.png`) });
    }
    const groups = await page.locator('.ad-pickers fieldset').evaluateAll((all) =>
      all.map((group) => ({
        legend: group.querySelector('legend').getBoundingClientRect().bottom,
        tops: [...group.querySelectorAll('label')].map((label) => label.getBoundingClientRect().top),
      })),
    );
    assert.deepEqual(groups.map((g) => g.tops.length), [3, 2], `${width}: trzy formaty i dwa języki`);
    for (const { legend, tops } of groups) {
      assert.ok(Math.max(...tops) - Math.min(...tops) < 1, `${width}: przyciski w jednym rzędzie, a są na ${tops}`);
      assert.ok(legend <= tops[0] + 0.5, `${width}: podpis nad przyciskami, a kończy się na ${legend}, przyciski od ${tops[0]}`);
    }
    console.log(`${width}: OK`);
    await page.close();
  }
} finally {
  await browser.close();
}
