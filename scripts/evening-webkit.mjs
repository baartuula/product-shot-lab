// Układ wyboru formatu i języka w WebKit (silnik Safari): podpis nad przyciskami, przyciski w jednym rzędzie.
// Do tego zrzuty odtwarzacza i porównania modeli oraz start czterech filmów porównania na 390 px.
// Gdy filmy nie ruszą, stan każdego z nich jest w webkit-390-modele-blad.json. Uruchamia go scripts/evening-mac.sh.
//   BASE_URL=http://... WYNIKI=folder node scripts/evening-webkit.mjs
// Brak WebKit: npx playwright install webkit
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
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
  await playModels();
} finally {
  await browser.close();
}

async function playModels() {
  const page = await browser.newPage(views[390]);
  const asked = new Set();
  page.on('request', (r) => /\/model-\w+\.[^/]*mp4/.test(r.url()) && asked.add(r.url()));
  // Strona po błędzie czyści filmy, więc powód trzeba zapisać, zanim ona zareaguje.
  await page.addInitScript(() => {
    window.filmErrors = [];
    const note = (video, what) => window.filmErrors.push({ film: video.dataset.src, what, code: video.error?.code, message: video.error?.message, readyState: video.readyState, networkState: video.networkState });
    addEventListener('error', (e) => e.target instanceof HTMLVideoElement && note(e.target, 'error'), true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const started = play.call(this);
      started.catch((e) => note(this, `play(): ${e.name}: ${e.message}`));
      return started;
    };
  });
  const box = page.locator('.shot-models');
  const read = () =>
    box.locator('video').evaluateAll((all) =>
      all.map((v) => ({ film: v.dataset.src, currentSrc: v.currentSrc, paused: v.paused, currentTime: v.currentTime, readyState: v.readyState, networkState: v.networkState, error: v.error && { code: v.error.code, message: v.error.message } })),
    );
  const readings = [];
  try {
    await page.goto(BASE_URL);
    await box.locator('.model-films').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    assert.deepEqual([...asked], [], 'przed kliknięciem nic się nie pobiera');

    const button = box.getByRole('button');
    await button.click();
    // Strona sama kończy nieudany start po 20 s.
    for (let i = 0; i < 230; i += 1) {
      readings[0] = await read();
      if (readings[0].every((v) => !v.paused && v.currentTime > 0)) break;
      await page.waitForTimeout(100);
    }
    // Film trwa 3,4 s, więc drugi odczyt wypada przed jego powtórką.
    await page.waitForTimeout(800);
    readings[1] = await read();
    await page.screenshot({ path: join(WYNIKI, 'webkit-390-modele-gra.png') });
    const [first, second] = readings;
    assert.equal(first.length, 4, 'cztery filmy');
    assert.equal(new Set(second.map((v) => v.currentSrc).filter(Boolean)).size, 4, 'cztery różne pliki');
    second.forEach((v, i) => {
      assert.ok(!first[i].paused && !v.paused, `${v.film}: nie gra`);
      assert.ok(v.currentTime > first[i].currentTime, `${v.film}: stoi, ${first[i].currentTime} i ${v.currentTime} s`);
    });
    assert.equal((await button.innerText()).trim(), 'Pause all 4 films');
    console.log(`390: cztery filmy grają, ${second.map((v, i) => `${first[i].currentTime.toFixed(2)} -> ${v.currentTime.toFixed(2)} s`).join(', ')}`);
  } catch (error) {
    const state = { error: error.message, asked: [...asked], readings, now: await read().catch(String), filmErrors: await page.evaluate(() => window.filmErrors).catch(String), message: await box.getByRole('status').innerText({ timeout: 2000 }).catch(String) };
    writeFileSync(join(WYNIKI, 'webkit-390-modele-blad.json'), JSON.stringify(state, null, 2));
    console.error(JSON.stringify(state, null, 2));
    await page.screenshot({ path: join(WYNIKI, 'webkit-390-modele-blad.png') }).catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}
