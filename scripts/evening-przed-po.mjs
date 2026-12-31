// Zrzuty i krótki film do strony "przed i po". Ten sam skrypt idzie na obu wersjach strony.
//   BASE_URL=http://... WYNIKI=folder node scripts/evening-przed-po.mjs przed|po
//   node scripts/evening-przed-po.mjs strona <folder przed> <folder po> <SHA przed> <SHA po> [wynik.json]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const [mode = 'po', ...rest] = process.argv.slice(2);
if (mode === 'strona') makePage(...rest);
else await shoot(mode);

async function shoot(name) {
  const { BASE_URL, WYNIKI = 'wyniki' } = process.env;
  if (!BASE_URL) throw new Error('Brak BASE_URL');
  mkdirSync(WYNIKI, { recursive: true });
  // Chrome odtwarza H.264; sam Chromium nie zawsze.
  const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
  const views = { komputer: { width: 1440, height: 900 }, telefon: { width: 390, height: 844 } };
  try {
    for (const [view, viewport] of Object.entries(views)) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: view === 'telefon' ? 2 : 1 });
      await page.goto(BASE_URL);
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
          scrollTo({ top: y, behavior: 'instant' });
          await new Promise((done) => setTimeout(done, 80));
        }
      });
      await page.waitForLoadState('networkidle');
      // To samo miejsce w obu wersjach: to, co stoi zaraz po galerii.
      const next = page.locator('main > section').nth(1);
      await next.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(WYNIKI, `${name}-${view}.png`) });
      if (await page.locator('#evening').count()) await page.locator('#evening').screenshot({ path: join(WYNIKI, `${name}-${view}-cala-sekcja.png`) });
      if (await page.locator('.shot-models').count()) await page.locator('.shot-models').screenshot({ path: join(WYNIKI, `${name}-${view}-modele.png`) });
      await page.close();
    }
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: join(WYNIKI, 'nagranie'), size: { width: 1280, height: 800 } } });
    await page.goto(BASE_URL);
    if (await page.locator('#evening').count()) {
      const wait = (ms) => page.waitForTimeout(ms);
      const box = page.locator('.evening > .clip');
      await box.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await wait(1000);
      await box.locator('[data-clip-play]').click();
      await wait(4500);
      for (const label of ['1:1', '9:16', 'Svenska']) {
        await box.locator('label', { hasText: label }).click();
        await wait(2800);
      }
      await box.locator('[data-clip-play]').click();
      await wait(600);
      const guide = page.locator('.guide');
      await guide.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await guide.locator('[data-clip-play]').click();
      await wait(5000);
      const models = page.locator('.shot-models');
      if (await models.count()) {
        await models.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
        await models.getByRole('button').click();
        await wait(5000);
      }
      const video = page.video();
      await page.close();
      await video.saveAs(join(WYNIKI, `${name}-film.webm`));
    } else await page.close();
    rmSync(join(WYNIKI, 'nagranie'), { recursive: true, force: true });
  } finally {
    await browser.close();
  }
}

function makePage(before, after, shaBefore, shaAfter, results) {
  const data = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
  const img = (dir, file) => (existsSync(join(dir, file)) ? `<img src="${data(join(dir, file), 'image/png')}" alt="${file}">` : '<p>Brak zrzutu.</p>');
  const stats = results && JSON.parse(readFileSync(results, 'utf8')).stats;
  const tests = stats ? `${stats.unexpected ? 'BŁĄD' : 'OK'}: testy w przeglądarce, dobre ${stats.expected}, złe ${stats.unexpected}, niestabilne ${stats.flaky}, pominięte ${stats.skipped}` : 'Testy w przeglądarce: brak wyniku.';
  const pair = (title, file) => `<h2>${title}</h2><div class="pair"><figure><figcaption>Przed (${shaBefore})</figcaption>${img(before, `przed-${file}.png`)}</figure><figure><figcaption>Po (${shaAfter})</figcaption>${img(after, `po-${file}.png`)}</figure></div>`;
  writeFileSync(join(after, 'przed-i-po.html'), `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Przed i po: An evening at home</title>
<style>body{max-width:1200px;margin:24px auto;padding:0 16px;font:18px/1.5 system-ui}img,video{max-width:100%;border:1px solid #ccc}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}</style>
<h1>Nowa sekcja z reklamą "An evening at home"</h1><p>Pod galerią jest teraz reklama w trzech formatach i dwóch językach oraz krótki opis, jak powstała.</p>
<h2>Klikanie po nowej sekcji (nagranie bez dźwięku)</h2><video controls src="${data(join(after, 'po-film.webm'), 'video/webm')}"></video>
${pair('Komputer: miejsce zaraz po galerii', 'komputer')}${pair('Telefon: miejsce zaraz po galerii', 'telefon')}
<h2>Porównanie czterech modeli wideo (nowe): 1440 i 390</h2>${img(after, 'po-komputer-modele.png')}${img(after, 'po-telefon-modele.png')}
<h2>Cała sekcja (nowe)</h2>${img(after, 'po-komputer-cala-sekcja.png')}${img(after, 'po-telefon-cala-sekcja.png')}
<h2>Co sprawdzono</h2><p>${tests}</p>
<h2>Czego nie sprawdzono</h2><ul><li>Prawdziwe Safari i iPhone.</li><li>Szwedzkie napisy przez osobę znającą język.</li><li>Dosłowna treść warunków HappyWan (znamy je ze streszczenia).</li></ul></html>`);
}
