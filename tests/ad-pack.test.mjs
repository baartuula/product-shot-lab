import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AD_ANGLES,
  AD_FORMAT_MAP,
  AD_FORMATS,
  AD_PRODUCT_PRESETS,
  buildAdPackPlan,
  buildAllCopyVariants,
  calculatePackCost,
  computeImagePlacement,
  contrastRatio,
  evaluateLayoutGuard,
  hexToRgb,
  intersectionArea,
  overlapRatio,
  renderAdOverlaySvg,
  WCAG_AA_NORMAL,
} from '../src/lib/ad-pack/index.ts';

test('collision math: intersectionArea and overlapRatio handle disjoint, partial and full overlap', () => {
  const a = { x: 0, y: 0, width: 100, height: 100 };
  const disjoint = { x: 120, y: 0, width: 100, height: 100 };
  const half = { x: 50, y: 0, width: 100, height: 100 };
  const covering = { x: -10, y: -10, width: 200, height: 200 };

  assert.equal(intersectionArea(a, disjoint), 0);
  assert.equal(overlapRatio(a, disjoint), 0);
  assert.equal(intersectionArea(a, half), 5000);
  assert.equal(overlapRatio(a, half), 0.5);
  assert.equal(overlapRatio(a, covering), 1);
});

test('contrast math: WCAG 2.1 boundaries match specification', () => {
  const black = { r: 0, g: 0, b: 0 };
  const white = { r: 255, g: 255, b: 255 };
  assert.equal(Math.round(contrastRatio(white, black)), 21);
  assert.equal(contrastRatio(white, white), 1);
  assert.ok(contrastRatio(hexToRgb('#1f1712'), white) > 15);
});

test('layout guard: clear preferred zone stays in place and passes WCAG AA', () => {
  const format = AD_FORMAT_MAP['1:1'];
  // Product sits cleanly on the right side; top-left is clear.
  const productBox = { x: 560, y: 120, width: 420, height: 760 };
  const result = evaluateLayoutGuard({
    format,
    productBox,
    backdropHex: '#25352d',
    preferredZone: 'top-left',
  });

  assert.equal(result.status, 'ok');
  assert.equal(result.selectedZone, 'top-left');
  assert.equal(result.relocated, false);
  assert.equal(result.maxOverlapRatio, 0);
  assert.equal(result.wcagAaPass, true);
  assert.ok(result.effectiveContrastRatio >= WCAG_AA_NORMAL);
});

test('layout guard: automatically relocates text when preferred zone collides with product', () => {
  const format = AD_FORMAT_MAP['4:5'];
  // Product fills the top half -> collides with preferred top-bar, bottom-bar is clear.
  const productBox = { x: 180, y: 40, width: 720, height: 640 };
  const result = evaluateLayoutGuard({
    format,
    productBox,
    backdropHex: '#25352d',
    preferredZone: 'top-bar',
  });

  assert.equal(result.status, 'relocated');
  assert.equal(result.relocated, true);
  assert.notEqual(result.selectedZone, 'top-bar');
  assert.equal(result.maxOverlapRatio, 0);
  assert.equal(result.wcagAaPass, true);
  assert.match(result.summary, /Moved from top-bar to/);
});

test('layout guard: flags warning when product occupies the entire safe area', () => {
  const format = AD_FORMAT_MAP['1:1'];
  const fullFrameProduct = { x: 40, y: 40, width: 1000, height: 1000 };
  const result = evaluateLayoutGuard({
    format,
    productBox: fullFrameProduct,
    backdropHex: '#25352d',
  });

  assert.equal(result.status, 'warning');
  assert.ok(result.maxOverlapRatio > 0.5);
  assert.ok(result.warnings.some((w) => w.includes('overlaps product box')));
});

test('layout guard: enforces WCAG AA via automatic scrim and warns when scrim is disabled', () => {
  const format = AD_FORMAT_MAP['9:16'];
  const productBox = { x: 100, y: 760, width: 880, height: 780 };
  // Mid-tone grey (#767676) has ~4.54 white and ~4.62 black, while #887668 has < 4.5 for both ink and white!
  const midTone = hexToRgb('#887668');
  assert.ok(contrastRatio({ r: 255, g: 255, b: 255 }, midTone) < WCAG_AA_NORMAL);
  assert.ok(contrastRatio({ r: 31, g: 23, b: 18 }, midTone) < WCAG_AA_NORMAL);

  const withScrim = evaluateLayoutGuard({
    format,
    productBox,
    backdropHex: '#887668',
    zoneBackgrounds: { 'top-bar': midTone },
    allowScrim: true,
  });
  assert.equal(withScrim.scrimApplied, true);
  assert.ok(withScrim.scrimColor !== null);
  assert.equal(withScrim.wcagAaPass, true);
  assert.ok(withScrim.effectiveContrastRatio >= WCAG_AA_NORMAL);

  const withoutScrim = evaluateLayoutGuard({
    format,
    productBox,
    backdropHex: '#887668',
    zoneBackgrounds: { 'top-bar': midTone },
    allowScrim: false,
  });
  assert.equal(withoutScrim.scrimApplied, false);
  assert.equal(withoutScrim.wcagAaPass, false);
  assert.equal(withoutScrim.status, 'warning');
  assert.ok(withoutScrim.warnings.some((w) => w.includes('below WCAG AA')));
});

test('cost calculator: offline reuse and local MacBook spend 0 credits and $0.00', () => {
  for (const mode of ['offline-reuse', 'local-mac']) {
    const cost = calculatePackCost({
      productId: 'coffee',
      productName: 'Ground coffee',
      basePhotoCredits: 8.31,
      basePhotoSeconds: 30.4,
      mode,
    });
    assert.equal(cost.totalCredits, 0);
    assert.equal(cost.totalUsd, 0);
    assert.equal(cost.creativeCount, 9);
    assert.equal(cost.creditsPerCreative, 0);
    assert.equal(cost.items.length, 4);
  }
});

test('cost calculator: cloud-base includes exact repo base credits and 0 for local pack steps', () => {
  const expected = [
    ['coffee', 8.31],
    ['oil', 8.43],
    ['lamp', 8.81],
  ];
  for (const [id, credits] of expected) {
    const preset = AD_PRODUCT_PRESETS.find((p) => p.id === id);
    assert.ok(preset);
    const cost = calculatePackCost({
      productId: preset.id,
      productName: preset.name,
      basePhotoCredits: preset.baseCredits,
      basePhotoSeconds: preset.baseSeconds,
      mode: 'cloud-base',
      usdPerCredit: 0.02,
    });
    assert.equal(cost.totalCredits, credits);
    assert.equal(cost.totalUsd, Math.round(credits * 0.02 * 10000) / 10000);
    assert.equal(cost.items[0].credits, credits);
    assert.deepEqual(
      cost.items.slice(1).map((i) => i.credits),
      [0, 0, 0],
    );
    assert.equal(cost.creativeCount, 9);
    assert.equal(cost.creditsPerCreative, Math.round((credits / 9) * 10000) / 10000);
  }
});

test('ad-pack plan: builds 3 formats x 3 angles with plain hyphens and valid SVG overlays', () => {
  for (const preset of AD_PRODUCT_PRESETS) {
    const plan = buildAdPackPlan({
      productId: preset.id,
      lang: 'en',
      benefit: 'Custom benefit - tested offline',
      costMode: 'offline-reuse',
    });
    assert.equal(plan.formats.length, AD_FORMATS.length);
    assert.equal(plan.cost.totalCredits, 0);

    const plCopy = buildAllCopyVariants(preset, 'pl', 'Krotka korzysc - bez chmury');
    for (const angle of AD_ANGLES) {
      assert.ok(plCopy[angle].headline.length > 5);
      assert.ok(plCopy[angle].body.includes('Krotka korzysc - bez chmury'));
    }

    for (const fmt of plan.formats) {
      const placement = computeImagePlacement(
        preset.sourceWidth,
        preset.sourceHeight,
        fmt.format.width,
        fmt.format.height,
        preset.productBox,
      );
      assert.ok(placement.productBox.width > 0 && placement.productBox.height > 0);

      const svg = renderAdOverlaySvg({
        format: fmt.format,
        copy: fmt.copyByAngle.outcome,
        guard: fmt.guard,
        showBoxes: true,
      });
      assert.match(svg, new RegExp(`width="${fmt.format.width}" height="${fmt.format.height}"`));
      assert.doesNotMatch(svg, /[\u2010-\u2015\u2212]/, 'only plain hyphens');
    }
  }
});
