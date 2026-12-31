// Checks on the built files, without a browser. Run by `npm run check`.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'node-html-parser';

const read = (dir) => readFileSync(`${dir}/index.html`, 'utf8');
const pages = { dist: parse(read('dist')), 'dist-probne': parse(read('dist-probne')) };
const files = (dir) => readdirSync(dir, { recursive: true }).map(String);

for (const [name, page] of Object.entries(pages)) {
  test(`${name}: hidden from search engines`, () => {
    assert.match(page.querySelector('meta[name=robots]').getAttribute('content'), /noindex/);
    assert.match(readFileSync(`${name}/robots.txt`, 'utf8'), /User-agent: \*\s+Disallow: \/\s*$/);
  });

  test(`${name}: every photo has a description and a size`, () => {
    const images = page.querySelectorAll('img');
    assert.ok(images.length > 15);
    for (const img of images) {
      assert.ok(img.getAttribute('alt')?.length > 5, img.toString());
      assert.ok(Number(img.getAttribute('width')) && Number(img.getAttribute('height')), img.toString());
    }
    for (const picture of page.querySelectorAll('picture')) {
      const types = picture.querySelectorAll('source').map((s) => s.getAttribute('type'));
      assert.deepEqual(types, ['image/avif', 'image/webp']);
    }
  });

  test(`${name}: every local file exists`, () => {
    const urls = [...read(name).matchAll(/(?:src|href|data-src)="(\/[^"]*)"|(\/_astro\/[^\s",)]+)/g)].map((m) => m[1] ?? m[2]);
    assert.ok(urls.length > 50);
    for (const url of new Set(urls)) assert.ok(existsSync(name + url), url);
  });

  test(`${name}: headings and links`, () => {
    const levels = page.querySelectorAll('h1, h2, h3, h4').map((h) => Number(h.tagName[1]));
    assert.equal(levels.filter((l) => l === 1).length, 1);
    levels.forEach((level, i) => assert.ok(i === 0 ? level === 1 : level <= levels[i - 1] + 1));
    const ids = page.querySelectorAll('[id]').map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, 'repeated id');
    for (const a of page.querySelectorAll('a[href^="#"]')) assert.ok(page.getElementById(a.getAttribute('href').slice(1)), a.toString());
  });
}

test('text follows the rules', () => {
  const html = read('dist');
  const text = pages.dist.querySelector('body').text;
  assert.doesNotMatch(html, /[\u2010-\u2015\u2212]/, 'only plain hyphens');
  assert.doesNotMatch(html, /emagine|klarvia|recruit/i);
  assert.doesNotMatch(html, /mailto:|tel:|[\w.]+@[\w-]+\.\w+/);
  assert.doesNotMatch(text, /unchanged product|coming soon/i);
  assert.match(text, /Eight takes\. Four kept\./);
  assert.match(text, /last finished job for each of the four products/);
  assert.match(text, /The four gallery films cost 46\.79 credits in total: 23\.46 for the steam clip in the coffee film, 6\.60 for an earlier pitchers film, now replaced by one that cost 0 credits, and 16\.73 for 16 music tracks, five of them used \(one in the evening ad\)\./);
  assert.match(text.replace(/\s+/g, ' '), /A Python script made the sounds of the objects, and the final chord in the coffee film\./);
  const { 1: approval } = /approval = '([^']+)'/.exec(readFileSync('src/data/process.ts', 'utf8'));
  assert.equal(text.split(approval).length, 2, 'who approved the results is said once');
  assert.equal(text.match(/overnight|approved/g)?.length ?? 0, approval.match(/overnight|approved/g)?.length ?? 0, 'no other text about approval');
  assert.match(pages.dist.querySelector('.hero').text, /Speculative work/);
  assert.match(pages.dist.querySelector('.footer').text, /not commissioned by the brands/);
});

test('about: the agreed bio, nothing about contact or a CV', () => {
  const html = read('dist');
  assert.equal(
    pages.dist.querySelector('#about .bio').text,
    'I build image and video workflows with ComfyUI, Blender and Python, working together with AI agents. My background is biomedical engineering, software testing and nine years of managing teams, so I care about accuracy, repeatability and cost as much as about the picture.',
  );
  assert.equal(pages.dist.querySelector('#about .lead').text.replace(/\s+/g, ' ').trim(), 'In this project I chose from the results and set the limits for quality and cost.');
  assert.equal(pages.dist.querySelectorAll('#about a, #about button').length, 0);
  assert.doesNotMatch(html, /to fill in|mailto:|tel:|#contact|get in touch/i);
  assert.doesNotMatch(html, /\bcontact\b|\bCV\b/i);
});

test('films, music and new products show up only when they are in the data', () => {
  const real = readFileSync('src/data/work.ts', 'utf8');
  const count = (page, selector) => page.querySelectorAll(selector).length;
  assert.equal(count(pages.dist, '[data-film]'), (real.match(/^    film: \{/gm) ?? []).length);
  assert.equal(count(pages['dist-probne'], '[data-film]'), 4);
  assert.equal(count(pages['dist-probne'], '.product'), count(pages.dist, '.product') + 2);
  assert.match(pages['dist-probne'].text, /Sample Music Model/);
  const music = /musicModel: FilmTool \| undefined = \{\s+name: '([^']+)'/.exec(real)?.[1];
  const text = pages.dist.querySelector('body').text;
  if (music) assert.ok(text.includes(`${music} generated the music`));
  else assert.doesNotMatch(text, /music/i);
  for (const page of Object.values(pages)) {
    for (const product of page.querySelectorAll('.product')) {
      assert.equal(count(product, '.film-note'), count(product, '[data-film]'), 'every film says how it was made');
    }
  }
  for (const video of pages['dist-probne'].querySelectorAll('video')) {
    assert.equal(video.getAttribute('preload'), 'none');
    assert.equal(video.getAttribute('src'), undefined);
    assert.notEqual(video.getAttribute('muted'), undefined);
  }
  for (const page of Object.values(pages)) {
    for (const film of page.querySelectorAll('[data-film]')) {
      assert.match(film.querySelector('video').getAttribute('poster'), /^\/_astro\/.+\.webp$/);
      assert.ok(film.querySelector('p.sr').text.length > 10, 'screen readers hear what the film shows');
    }
  }
});

test('the ComfyUI graphs come with the cleaned files, unchanged', () => {
  const steps = pages.dist.querySelectorAll('.step');
  const graphs = [[steps[3], 'product-photo-flux3.json', 30, 4], [steps[5], 'coffee-steam-wan22.json', 18, 1]];
  assert.equal(pages.dist.querySelectorAll('[data-workflow]').length, graphs.length);
  assert.equal(files('dist').filter((f) => f.endsWith('.json')).length, graphs.length);
  for (const [step, name, nodes, pictures] of graphs) {
    const box = step.querySelector('[data-workflow]');
    const link = box.querySelector('a[download]');
    assert.equal(link.getAttribute('download'), name);
    const json = readFileSync(`dist${link.getAttribute('href')}`, 'utf8');
    assert.equal(json, readFileSync(`src/assets/workflow/${name}`, 'utf8'));
    assert.doesNotMatch(json, /\/home|\/Users|api_?key|[\w.]+@[\w-]+\.\w+|emagine|klarvia/i, `${name}: use the cleaned file`);
    assert.equal(JSON.parse(json).nodes.length, nodes);
    assert.match(box.querySelector('.workflow-text').text, new RegExp(`This graph with ${nodes} nodes`));
    const links = box.querySelectorAll('a[data-enlarge]');
    assert.equal(links.length, pictures);
    for (const a of links) {
      const dialog = a.nextElementSibling;
      assert.equal(a.getAttribute('href'), dialog.querySelector('img').getAttribute('src'));
      assert.equal(dialog.querySelector('img').getAttribute('loading'), 'lazy');
      assert.equal(dialog.getAttribute('open'), undefined);
    }
  }
  const labels = pages.dist.querySelectorAll('dialog').map((d) => d.getAttribute('aria-label'));
  assert.equal(new Set(labels).size, labels.length);
});

test('model benchmark: numbers as in summary.md, no row without a measurement', () => {
  const section = pages.dist.querySelector('#benchmark');
  const rows = section.querySelectorAll('tbody tr').map((row) => row.querySelectorAll('th, td').map((cell) => cell.text.trim()));
  // Copied from benchmark/summary.md: GPT (Codex Astra) / Gemini (Neon).
  assert.deepEqual(rows.map((row) => row.slice(0, 5)), [
    ['FLUX 3 Klein', '5.0 / 4.25', '4.5 / 5.0', '4.25 / 4.0', '4.65 (measured once)'],
    ['FLUX.2 klein 4B', '4.25 / 4.5', '3.5 / 3.75', '3.5 / 3.5', '1.8-2.6'],
    ['Nano Banana 3', '5.0 / 4.5', '4.75 / 4.75', '5.0 / 4.75', '16.8-17.9'],
    ['Qwen-Image-Edit-2511', '2.25 / 2.25', '3.75 / 3.0', '3.25 / 3.25', '2.8-5.3'],
  ]);
  for (const row of rows) assert.ok(row.length === 7 && row.every(Boolean), `empty cell: ${row}`);
  assert.deepEqual(rows.map((row) => row[5].split(',')[0]), ['FLUX Kommunity v1.0', 'Apache 2.0', 'Google API terms', 'Apache 2.0']);
  assert.match(rows[3][6], /4 steps.*More steps were not tested/);
  assert.doesNotMatch(section.text, /MacBook|not measured/i);

  const text = section.text.replace(/\s+/g, ' ');
  for (const words of ['GPT first, Gemini second', 'One image per model and product', 'refined earlier on FLUX 3', 'same vendor as Nano Banana 3', 'cost of FLUX 3 was measured once. For three products, the costs of Qwen and FLUX.2 are averages of one job with three images', 'Nano Banana 3 ran at 1024 px, the others at 1440 px. All were compared at 1024 px', 'AI judges, not from a person', 'raw, before any lettering repair']) {
    assert.ok(text.includes(words), words);
  }
  assert.equal(section.querySelectorAll('details').length, 0, 'the limits are not folded');

  const names = rows.map((row) => row[0]);
  const sets = section.querySelectorAll('.set');
  assert.deepEqual(sets.map((set) => set.getAttribute('data-set')), section.querySelectorAll('input[type=radio]').map((input) => input.getAttribute('value')));
  assert.equal(section.querySelectorAll('input[checked]').length, 1);
  for (const set of sets) {
    assert.deepEqual(set.querySelectorAll('figcaption').map((c) => c.text), ['Shop photo', '3D scene', ...names]);
    for (const img of set.querySelectorAll('img')) assert.equal(img.getAttribute('loading'), 'lazy');
  }
});

test('cloud or MacBook: four pairs, numbers only from the data file', () => {
  const section = pages.dist.querySelector('#local');
  const flat = (el) => el.text.replace(/\s+/g, ' ').trim();
  const text = flat(section);
  const data = readFileSync('src/data/local.ts', 'utf8');
  const pairs = section.querySelectorAll('.local-pair');
  assert.deepEqual(pairs.map((p) => p.getAttribute('data-pair')), ['coffee', 'oil', 'pitchers', 'lamp']);
  assert.deepEqual(section.querySelectorAll('input[type=radio]').map((i) => i.getAttribute('value')), pairs.map((p) => p.getAttribute('data-pair')));
  for (const pair of pairs) {
    const [cloud, mac, ...rest] = pair.querySelectorAll('img');
    assert.equal(rest.length, 0);
    assert.match(cloud.getAttribute('alt'), /^Made in the cloud: /);
    assert.match(mac.getAttribute('alt'), /^Made on a MacBook: /);
    assert.deepEqual(['width', 'height', 'sizes'].map((a) => cloud.getAttribute(a)), ['width', 'height', 'sizes'].map((a) => mac.getAttribute(a)));
    assert.deepEqual(pair.querySelectorAll('figcaption').map(flat), ['Cloud', 'MacBook']);
    const slider = pair.querySelector('input[type=range]');
    assert.ok(pair.querySelector(`label[for=${slider.id}]`).text.length > 10);
    assert.equal(slider.getAttribute('aria-valuetext'), '50% cloud, 50% MacBook');
  }
  for (const img of section.querySelectorAll('img')) assert.equal(img.getAttribute('loading'), 'lazy');

  const cells = section.querySelectorAll('tbody tr').map((row) => row.querySelectorAll('th, td').map(flat));
  assert.deepEqual(cells.slice(0, 2), [
    ['Time per image', 'about 15 s of GPU time', 'about 12-13 minutes'],
    ['Cost per image', 'about 4 credits', '0 credits'],
  ]);
  for (const cell of cells.flatMap((row) => row.slice(1))) assert.ok(data.includes(`'${cell}'`), cell);
  const component = readFileSync('src/components/Local.astro', 'utf8');
  assert.doesNotMatch(component, /12-13|15 s|M3 Max|int8|bf16|0 credits|4 credits|Wan 2|85\.9|21 min|23\.46|640x|704x/, 'the numbers live in src/data/local.ts');
  for (const words of ['measured on the eucalyptus oil. They are not a mean', 'first measurement', 'same scene, prompt and seed', 'int8 and bf16', 'do not come from the hardware alone', 'These are raw results']) assert.ok(text.includes(words), words);
  assert.doesNotMatch(text, /identical|no difference|times faster|times slower/i);
  assert.match(section.innerHTML, /48(\u00a0|&nbsp;|&#160;)GB/, 'the number and the unit stay together');
  assert.equal(section.querySelectorAll('.local-notes').length, 1, 'the notes are there once');
  assert.ok(section.querySelectorAll('.local-notes li').length <= 3, 'at most three notes under the photos');
});

test('cloud or MacBook: two silent films with their facts', () => {
  const section = pages.dist.querySelector('#local .steam');
  const flat = (el) => el.text.replace(/\s+/g, ' ').trim();
  const videos = section.querySelectorAll('video');
  assert.equal(videos.length, 2);
  assert.equal(section.querySelectorAll('[data-film]').length, 0, 'films.ts would start them on its own');
  assert.deepEqual(section.querySelectorAll('figcaption').map(flat), ['Cloud', 'MacBook']);
  for (const [i, name] of ['steam-cloud', 'steam-mac'].entries()) {
    const video = videos[i];
    assert.match(video.getAttribute('data-src'), new RegExp(`^/_astro/${name}\\..+\\.mp4$`));
    assert.match(video.getAttribute('poster'), new RegExp(`^/_astro/${name}\\..+\\.webp$`));
    assert.ok(existsSync(`dist${video.getAttribute('poster')}`));
    assert.equal(video.getAttribute('src'), undefined);
    assert.equal(video.getAttribute('preload'), 'none');
    for (const on of ['muted', 'playsinline']) assert.notEqual(video.getAttribute(on), undefined, on);
    for (const off of ['autoplay', 'loop', 'controls']) assert.equal(video.getAttribute(off), undefined, off);
    // Copied from the source without coding it again, and still without sound.
    assert.ok(!readFileSync(`src/assets/local/${name}.mp4`).includes('mp4a'), `${name}: no sound`);
  }
  assert.equal(section.querySelectorAll('button').length, 1, 'one button, none for the sound');
  // The parser leaves the inside of <noscript> as text.
  const links = [...section.querySelector('noscript').innerHTML.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(links, videos.map((v) => v.getAttribute('data-src')));

  const cells = section.querySelectorAll('tbody tr').map((row) => row.querySelectorAll('th, td').map(flat));
  assert.deepEqual(cells, [
    ['Time for the clip', '85.9 s of GPU time', '21 min 13 s'],
    ['Cost of the clip', '23.46 credits', '0 credits'],
    ['Model', 'Wan 2.2 14B, 4 steps', 'Wan 2.2 5B, 20 steps'],
    ['Size and length', '640x640, about 5 s', '704x704, about 5 s'],
  ]);
  const text = flat(section);
  for (const words of ['two different models, not only different hardware', 'one full clip on the MacBook', 'A download was running in the background', 'AI clips for product films in the cloud']) assert.ok(text.includes(words), words);
});

test('series: six products as in report.csv, the planter as a failure', () => {
  const section = pages.dist.querySelector('#series');
  const flat = (el) => el.text.replace(/\s+/g, ' ').trim();
  const text = flat(section);
  const order = pages.dist.querySelectorAll('main > section').map((s) => s.id);
  assert.equal(order.indexOf('local'), order.indexOf('benchmark') + 1);
  assert.equal(order.indexOf('series'), order.indexOf('local') + 1);
  assert.equal(order.indexOf('numbers'), order.indexOf('series') + 1);
  assert.ok(read('dist').includes('<code>python run_series.py --limit 70 --run runs/&lt;name&gt;</code>'), 'the command');
  assert.deepEqual(section.querySelectorAll('.score div').map((d) => [flat(d.querySelector('dd')), flat(d.querySelector('dt'))]), [
    ['2 of 6', 'usable straight away'],
    ['5 of 6', 'usable after print repair'],
  ]);

  // Copied from runs/series-1/report.csv and runs/series-1-repair/README.md.
  const cards = section.querySelectorAll('.card');
  assert.deepEqual(cards.map((card) => [card.getAttribute('data-series'), ...card.querySelectorAll('.result strong, .result span, .cost').map(flat)]), [
    ['tea-box', 'Usable', 'Checker: passed', '5.19 credits'],
    ['laundry-detergent', 'Usable after repair', 'Checker: needs review', '4.68 credits'],
    ['hand-soap', 'Usable after repair', 'Checker: needs review', '4.15 credits'],
    ['planter', 'Failure: not usable', 'Checker: passed', '4.21 credits + 4.13 for the second shot'],
    ['dutch-oven', 'Usable after repair', 'Checker: rejected', '4.91 credits'],
    ['vase', 'Usable', 'Checker: passed', '4.21 credits'],
  ]);
  const labels = cards.map((card) => card.querySelectorAll('figcaption').map(flat));
  const repaired = ['Shop photo', 'Automatic', 'After repair', 'Before, enlarged', 'After, enlarged'];
  const second = ['Shop photo', 'First shot', 'Second shot', 'First shot, enlarged', 'Second shot, enlarged'];
  assert.deepEqual(labels, [repaired.slice(0, 2), repaired, repaired, second, repaired, repaired.slice(0, 2)]);
  assert.deepEqual(section.querySelectorAll('.failure').map((card) => card.getAttribute('data-series')), ['planter']);
  assert.match(flat(cards[3]), /does not compare surface texture.*weaker but still there.*passed it again/);
  assert.match(flat(cards[2]), /pictograms are still slightly simplified/);

  for (const words of [
    'records its cost. Before that, each product needs one short entry with its size and description, and a script builds its 3D scene in Blender.',
    'An AI assistant judged what is usable, not Bartosz.',
    'The series cost 27.35 credits and the second shot of the planter 4.13, together 31.48. The print repair cost 0 credits. Each of the six jobs took 20 to 39 seconds.',
    'The model made three products 14-29% larger than in the 3D scene, and the print repair does not change that.',
    'edited shop photos of these six products, not on pictures from the model. It passed 3 of 62 bad ones. It rejected none of the 36 good ones, but sent 16 of them to a person.',
    'The script checks the remaining budget before starting each job, resumes after a break and never writes the API key to a file or a log',
  ]) assert.ok(text.includes(words), words);
  assert.equal(section.querySelectorAll('details, script, input').length, 0, 'everything is visible, without JavaScript');
  for (const img of section.querySelectorAll('img')) assert.equal(img.getAttribute('loading'), 'lazy');

  assert.match(flat(pages.dist.querySelector('#numbers')), /What the series cost\s*The six products of the series cost 27\.35 credits and the second shot of the planter 4\.13, together 31\.48\. The takes counted above do not include them\./);
  assert.match(flat(pages.dist.querySelector('.footer')), /six photos of the series also got a new background and light, and on three of them the print was partly put back/);
});

test('try-on: the numbers as in the report, the sun print as a failure', () => {
  const section = pages.dist.querySelector('#try-on');
  const flat = (el) => el.text.replace(/\s+/g, ' ').trim();
  const text = flat(section);
  assert.deepEqual(section.querySelectorAll('.score dd').map(flat), ['15 Pass', '4 Detail changed', '1 Fail']);
  const pairs = section.querySelectorAll('[data-pair]');
  assert.deepEqual(pairs.map((p) => p.getAttribute('data-pair')), Array.from({ length: 20 }, (_, i) => `u${String(i + 1).padStart(2, '0')}`));
  // Copied from seria/metryki.csv: the length laid flat.
  assert.deepEqual(pairs.map((p) => Number(/(\d+) cm/.exec(flat(p.querySelector('p')))[1])), [69, 66, 66, 64, 66, 66, 59, 66, 71, 65, 68, 70, 59, 68, 70, 58, 64, 67, 70, 66]);
  const marked = (name) => pairs.filter((p) => p.classNames.split(' ').includes(name)).map((p) => p.getAttribute('data-pair'));
  assert.deepEqual(marked('detail'), ['u08', 'u09', 'u12', 'u20']);
  assert.deepEqual(marked('fail'), ['u15']);
  assert.deepEqual(section.querySelectorAll('[data-fix]').map((c) => [c.getAttribute('data-fix'), flat(c.querySelector('.result'))]), [['u11', 'Fixed'], ['u17', 'Fixed'], ['u15', 'Not fixed']]);
  for (const words of [
    'The first run gave 13 pass, 4 with a changed detail and 3 fail.',
    'cost 69.38 Comfy Cloud credits: 58.76 for the 20 pairs and 10.62 for the repeat',
    'only 4 of the 18 pairs', '0.94 is the drape factor', 'not an independent measurement', '3.1 dE2000', 'The person is fictional',
  ]) assert.ok(text.includes(words), words);
  for (const img of section.querySelectorAll('img')) assert.equal(img.getAttribute('loading'), 'lazy');
});

test('quality gate: the numbers as in the report, the planter as a missed defect', () => {
  const section = pages.dist.querySelector('#quality-gate');
  const flat = (el) => el.text.replace(/\s+/g, ' ').trim();
  const text = flat(section);
  assert.deepEqual(section.querySelectorAll('[data-decision]').map((c) => [c.getAttribute('data-decision'), flat(c.querySelector('strong'))]), [
    ['tea-box', 'PASS'], ['hand-soap', 'REVIEW'], ['dutch-oven', 'REJECT'], ['planter', 'PASS'],
  ]);
  assert.deepEqual(section.querySelectorAll('.failure').map((c) => c.getAttribute('data-decision')), ['planter']);
  assert.deepEqual(section.querySelectorAll('.score dd').map(flat), ['40 of 40', '225']);
  // Copied from evaluation/results/comfyui-loader/summary.md.
  assert.deepEqual(section.querySelectorAll('.gate-results tbody tr').map((r) => r.querySelectorAll('td').map(flat)), [
    ['104', '0 of 68', '0 of 36', '12 of 36'],
    ['98', '3 of 62', '0 of 36', '16 of 36'],
    ['13', '0 of 7', '0 of 6', '6 of 6'],
    ['10', '2 of 5', '0 of 5', '3 of 5'],
  ]);
  for (const words of ['ComfyUI 0.50.0, on a CPU', '3 decisions changed', 'Surface texture is not compared', 'does not replace a person', 'GPL-3.0']) assert.ok(text.includes(words), words);
  for (const img of section.querySelectorAll('img')) assert.equal(img.getAttribute('loading'), 'lazy');
});

test('phone: the button stands right after the description', () => {
  const order = pages.dist.querySelector('.hero-text').childNodes.filter((n) => n.tagName).map((n) => n.classNames || n.tagName);
  assert.deepEqual(order, ['H1', 'lead', 'button', 'by', 'spec']);
});

test('without a graph in the data nothing stands in its place', () => {
  const steps = pages['dist-probne'].querySelectorAll('.step');
  assert.ok(steps[3].querySelector('[data-workflow]'));
  assert.equal(steps[5].querySelectorAll('[data-workflow], dialog, [download]').length, 0);
});

test('the notes under the films say what is a render and what a model added', () => {
  const note = (name) => pages.dist.querySelectorAll('.product').find((p) => name.test(p.querySelector('h3').text)).querySelector('.film-note').text;
  for (const name of [/lamp/i, /oil/i]) assert.match(note(name), /3D render from Blender, not video from a generative model/);
  assert.match(note(/coffee/i), /3D render from Blender.*Wan 2\.2 added only the steam.*not from the video model/);
  assert.match(note(/pitchers/i), /FLUX 3 Klein photo, left as it was.*3D scan from Poly Haven.*Bullet physics engine.*Blender rendered them/);
  assert.doesNotMatch(note(/pitchers/i), /Wan|backwards/);
  const lemon = pages.dist.querySelectorAll('.licences tbody tr').find((row) => /Poly Haven/.test(row.text));
  assert.equal(lemon.querySelector('a').getAttribute('href'), 'https://polyhaven.com/a/lemon');
  assert.equal(lemon.querySelector('a').text, 'CC0');
});

test('films are light, start before they are fully loaded, and the product films have sound', () => {
  for (const f of files('dist').filter((f) => f.endsWith('.mp4'))) {
    const data = readFileSync(`dist/${f}`);
    assert.ok(data.length < 6_000_000, `${f}: too heavy`);
    assert.ok(data.indexOf('moov') < data.indexOf('mdat'), `${f}: use -movflags +faststart`);
    assert.ok(data.includes('avc1'), `${f}: needs H.264 video`);
    // The cloud and MacBook clips, the motion guide with its result and the four models have no sound on purpose.
    if (!/(steam-(cloud|mac)|guide-and-result|model-(wan|ltx|happywan|kling))\./.test(f)) assert.ok(data.includes('mp4a'), `${f}: needs AAC sound`);
  }
});

test('no sample data in dist', () => {
  // The whole word: the graphs have samplers.
  assert.doesNotMatch(read('dist'), /\bsamples?\b/i);
  assert.deepEqual(files('dist').filter((f) => /sample/i.test(f)), []);
});

test('no single photo is too heavy', () => {
  for (const f of files('dist').filter((f) => /\.(avif|webp)$/.test(f))) assert.ok(statSync(`dist/${f}`).size < 700_000, f);
});

test('the evening ad: six versions, honest about the project', () => {
  const section = pages.dist.querySelector('#evening');
  const text = section.text.replace(/\s+/g, ' ');
  const links = pages.dist.querySelectorAll('.evening > .clip [data-file]');
  assert.deepEqual(links.map((a) => a.getAttribute('data-file')), ['16x9-en', '16x9-sv', '1x1-en', '1x1-sv', '9x16-en', '9x16-sv']);
  for (const a of links) {
    const id = a.getAttribute('data-file');
    assert.match(a.getAttribute('href'), new RegExp(`/evening-${id}\\..*mp4$`));
    assert.match(a.getAttribute('data-poster'), new RegExp(`/title-${id}\\.`));
  }
  for (const video of section.querySelectorAll('video')) {
    assert.equal(video.getAttribute('src'), undefined, 'nothing is downloaded before Play');
    assert.equal(video.getAttribute('preload'), 'none');
  }
  assert.match(text, /my own project, not a commission: the brand behind it is invented, and the woman was generated with AI/);
  assert.match(text, /A language model wrote the script/);
  const costs = section.querySelectorAll('.ad-costs dd').map((d) => Number.parseFloat(d.text));
  assert.deepEqual(costs, [411.54, 422.42, 0, 833.96]);
  assert.equal((costs[0] + costs[1] + costs[2]).toFixed(2), costs[3].toFixed(2), 'the rows add up');
  assert.match(text, /Only Comfy credits, without subscriptions, work and electricity/);
  assert.equal(section.querySelectorAll('.ad-text [lang=sv]').length, 4);
});

test('four video models: numbers from the reports, who judged, and the limits', () => {
  const box = pages.dist.querySelector('.shot-models');
  const text = box.text.replace(/\s+/g, ' ');
  // 6-porownanie/wyniki.json and oceny-w-ciemno.md: time, cost, then pattern, hand, water, background.
  const report = {
    'Wan 2.2 5B': ['31 min on a MacBook', '0 credits', 5, 5, 2, 5, 'Apache 2.0'],
    'LTX-2.5 distilled': ['about 28 s, cloud', '4.14 credits', 5, 5, 5, 5, 'LTX-2.x Community License'],
    HappyWan: ['about 216 s, cloud', '120.69 credits', 5, 5, 4, 5, 'Alibaba Cloud terms'],
    'Kling 4.5 preview': ['about 218 s, cloud', '296.90 credits', 5, 5, 5, 5, 'Kling user policy: no commercial use without written consent'],
  };
  const rows = box.querySelectorAll('tbody tr').map((row) => [row.querySelector('th').text.trim(), row.querySelectorAll('td').map((td) => td.text.trim())]);
  assert.deepEqual(rows, Object.entries(report).map(([name, cells]) => [name, cells.map((cell) => (typeof cell === 'number' ? `${cell}/5` : cell))]));
  assert.deepEqual(box.querySelectorAll('thead th').slice(1).map((th) => th.text.trim()), box.querySelector('tbody tr').querySelectorAll('td').map((td) => td.getAttribute('data-label')));

  const films = box.querySelectorAll('[data-model]');
  assert.deepEqual(films.map((f) => f.getAttribute('data-model')), ['wan', 'ltx', 'happywan', 'kling']);
  for (const film of films) {
    assert.match(film.querySelector('video').getAttribute('data-src'), new RegExp(`/model-${film.getAttribute('data-model')}\\..*mp4$`));
    assert.match(film.text, /AI-generated video/);
    assert.equal(/Only for comparison, not used in the ad/.test(film.text), film.getAttribute('data-model') === 'kling');
  }
  assert.match(text, /the same photo and the same prompt.*one try, so this is an example, not a ranking/);
  assert.match(text, /Gemini scored each film on its own, without the names of the models\. Bartosz gave no scores\./);
  assert.match(text, /The times are not equal measurements/);
  assert.match(text, /Kling film was made in 1080p and the others in about 720p, so the prices are not for the same size/);
  assert.match(text, /None of these four films is in the ad/);
  assert.equal(pages['dist-probne'].querySelectorAll('.shot-models [data-model]').length, 4);
});
