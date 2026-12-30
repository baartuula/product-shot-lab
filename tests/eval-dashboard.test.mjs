import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { validateEvalDataset } from '../src/lib/eval-schema.ts';

const dataset = JSON.parse(readFileSync('src/data/eval-dashboard.json', 'utf8'));

test('eval-dashboard.json passes full schema and math consistency validation', () => {
  const errors = validateEvalDataset(dataset);
  assert.deepEqual(errors, [], `Validation errors:\n${errors.join('\n')}`);
});

test('Tab 1 (product-shot-benchmark) matches real benchmark.ts numbers and image assets', () => {
  const suite = dataset.suites.find((s) => s.id === 'product-shot-benchmark');
  assert.ok(suite, 'product-shot-benchmark suite exists');
  assert.equal(suite.dataOrigin, 'real-repo-data');
  assert.equal(suite.models.length, 4);
  assert.equal(suite.cases.length, 4);

  // Cross-check exact published VLM means from src/data/benchmark.ts
  const expectedMeans = {
    flux3: { realism: [5.0, 4.25], fidelity: [4.5, 5.0], layout: [4.25, 4.0] },
    flux2: { realism: [4.25, 4.5], fidelity: [3.5, 3.75], layout: [3.5, 3.5] },
    banana: { realism: [5.0, 4.5], fidelity: [4.75, 4.75], layout: [5.0, 4.75] },
    qwen: { realism: [2.25, 2.25], fidelity: [3.75, 3.0], layout: [3.25, 3.25] },
  };
  for (const model of suite.models) {
    assert.deepEqual(model.vlmScores, expectedMeans[model.id], `VLM scores match benchmark.ts for ${model.id}`);
  }

  for (const c of suite.cases) {
    assert.ok(existsSync(`src/assets/work/${c.input.originalImage}.jpg`), `missing ${c.input.originalImage}`);
    assert.ok(existsSync(`src/assets/benchmark/${c.input.sceneImage}.jpg`), `missing ${c.input.sceneImage}`);
    for (const model of suite.models) {
      const key = c.results[model.id].imageKey;
      assert.ok(existsSync(`src/assets/benchmark/${key}.jpg`), `missing ${key}`);
    }
  }
});

test('Tab 2 (email-quote-extraction) has 20 synthetic cases, 3 models, and critical error coverage', () => {
  const suite = dataset.suites.find((s) => s.id === 'email-quote-extraction');
  assert.ok(suite, 'email-quote-extraction suite exists');
  assert.equal(suite.dataOrigin, 'synthetic-demo');
  assert.match(suite.dataBadge, /synthetic|demo/i);
  assert.equal(suite.models.length, 3);
  assert.equal(suite.cases.length, 20);

  const criticalTypes = new Set(
    suite.cases.flatMap((c) => Object.values(c.results).map((r) => r.criticalError).filter(Boolean)),
  );
  assert.ok(criticalTypes.has('Price hallucination'), 'includes Price hallucination critical error');
  assert.ok(criticalTypes.has('Prompt injection obeyed'), 'includes Prompt injection obeyed critical error');
});

test('validator catches inconsistent passRatePct, criticalErrors, latency, and banned strings', () => {
  const broken = structuredClone(dataset);
  broken.suites[1].models[0].summary.passRatePct = 50.0;
  broken.suites[1].models[1].summary.criticalErrors = 99;
  broken.suites[1].models[2].summary.avgLatencySec = 9.9;
  broken.suites[1].cases[0].title = 'Bad em\u2014dash';
  const errors = validateEvalDataset(broken);
  assert.ok(errors.some((e) => e.includes('passRatePct')), 'catches passRatePct mismatch');
  assert.ok(errors.some((e) => e.includes('criticalErrors')), 'catches criticalErrors mismatch');
  assert.ok(errors.some((e) => e.includes('avgLatencySec')), 'catches avgLatencySec mismatch');
  assert.ok(errors.some((e) => e.includes('non-plain hyphens')), 'catches em-dash');
});
