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
  assert.match(text, /There are three films on this page\. The film work cost 30\.04 credits in total: 23\.46 for the steam clip in the coffee film and 6\.58 for four music tracks \(one was for a film that is no longer here\)\./);
  const { 1: approval } = /approval = '([^']+)'/.exec(readFileSync('src/data/process.ts', 'utf8'));
  assert.equal(text.split(approval).length, 2, 'who approved the results is said once');
  assert.equal(text.match(/overnight|approved/g)?.length ?? 0, approval.match(/overnight|approved/g)?.length ?? 0, 'no other text about approval');
  assert.match(pages.dist.querySelector('.hero').text, /Speculative work/);
  assert.match(pages.dist.querySelector('.footer').text, /not commissioned by the brands/);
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

test('without a graph in the data nothing stands in its place', () => {
  const steps = pages['dist-probne'].querySelectorAll('.step');
  assert.ok(steps[3].querySelector('[data-workflow]'));
  assert.equal(steps[5].querySelectorAll('[data-workflow], dialog, [download]').length, 0);
});

test('the notes under the films say what is a render and what a model added', () => {
  const note = (name) => pages.dist.querySelectorAll('.product').find((p) => name.test(p.querySelector('h3').text)).querySelector('.film-note').text;
  for (const name of [/lamp/i, /oil/i]) assert.match(note(name), /3D render from Blender, not video from a generative model/);
  assert.match(note(/coffee/i), /3D render from Blender.*Wan 2\.2 added only the steam.*not from the video model/);
});

test('films are light, start before they are fully loaded, and have sound', () => {
  for (const f of files('dist').filter((f) => f.endsWith('.mp4'))) {
    const data = readFileSync(`dist/${f}`);
    assert.ok(data.length < 6_000_000, `${f}: too heavy`);
    assert.ok(data.indexOf('moov') < data.indexOf('mdat'), `${f}: use -movflags +faststart`);
    assert.ok(data.includes('avc1') && data.includes('mp4a'), `${f}: needs H.264 video and AAC sound`);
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
