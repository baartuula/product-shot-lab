import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { validateEvalDataset } from '../src/lib/eval-schema.ts';

const dataset = JSON.parse(readFileSync('src/data/eval-dashboard.json', 'utf8'));

/** Parse the published 4-product VLM means directly from src/data/benchmark.ts (no hardcoded copies). */
function readBenchmarkMeansFromSource() {
  const src = readFileSync('src/data/benchmark.ts', 'utf8');
  const means = {};
  const blockRegex =
    /id:\s*'([^']+)'[\s\S]*?realism:\s*\['([^']+)',\s*'([^']+)'\][\s\S]*?fidelity:\s*\['([^']+)',\s*'([^']+)'\][\s\S]*?layout:\s*\['([^']+)',\s*'([^']+)'\]/g;
  for (const m of src.matchAll(blockRegex)) {
    means[m[1]] = {
      realism: [Number(m[2]), Number(m[3])],
      fidelity: [Number(m[4]), Number(m[5])],
      layout: [Number(m[6]), Number(m[7])],
    };
  }
  return means;
}

test('eval-dashboard.json passes full schema and math consistency validation', () => {
  const errors = validateEvalDataset(dataset);
  assert.deepEqual(errors, [], `Validation errors:\n${errors.join('\n')}`);
});

test('Tab 1 (product-shot-benchmark) matches src/data/benchmark.ts directly and all image assets exist', () => {
  const suite = dataset.suites.find((s) => s.id === 'product-shot-benchmark');
  assert.ok(suite, 'product-shot-benchmark suite exists');
  assert.equal(suite.dataOrigin, 'real-repo-data');
  assert.equal(suite.models.length, 4);
  assert.equal(suite.cases.length, 4);

  const sourceMeans = readBenchmarkMeansFromSource();
  assert.equal(Object.keys(sourceMeans).length, 4, 'parsed all 4 models from src/data/benchmark.ts');
  for (const model of suite.models) {
    assert.deepEqual(model.vlmScores, sourceMeans[model.id], `VLM scores match src/data/benchmark.ts for ${model.id}`);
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

test('validator catches inconsistent metrics, missing required fields, and VLM mutations without throwing', () => {
  const broken = structuredClone(dataset);
  broken.suites[1].models[0].summary.passRatePct = 50.0;
  broken.suites[1].models[1].summary.criticalErrors = 99;
  broken.suites[1].models[2].summary.avgLatencySec = 9.9;
  broken.suites[1].cases[0].title = 'Bad em\u2014dash';
  delete broken.suites[1].models[0].summary.costDisplay;
  delete broken.suites[1].cases[1].results;

  const errors = validateEvalDataset(broken);
  assert.ok(errors.some((e) => e.includes('passRatePct')), 'catches passRatePct mismatch');
  assert.ok(errors.some((e) => e.includes('criticalErrors')), 'catches criticalErrors mismatch');
  assert.ok(errors.some((e) => e.includes('avgLatencySec')), 'catches avgLatencySec mismatch');
  assert.ok(errors.some((e) => e.includes('non-plain hyphens')), 'catches em-dash');
  assert.ok(errors.some((e) => e.includes('summary.costDisplay')), 'catches missing summary.costDisplay');
  assert.ok(errors.some((e) => e.includes('missing results object')), 'catches missing cases[i].results without TypeError');

  // VLM score mutations (out of 1-5 range and mean mismatch)
  const vlmBroken = structuredClone(dataset);
  vlmBroken.suites[0].models[0].vlmScores.realism = [5.0, 4.9];
  vlmBroken.suites[0].cases[0].results.banana.scores.layout = [6, 5];
  const vlmErrors = validateEvalDataset(vlmBroken);
  assert.ok(vlmErrors.some((e) => e.includes('realism[1] mean')), 'catches VLM mean mismatch');
  assert.ok(vlmErrors.some((e) => e.includes('must be a numeric pair in range 1-5')), 'catches out-of-range image score');
});
