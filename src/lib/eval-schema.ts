// Schema types and consistency validator for src/data/eval-dashboard.json.

export type EvalVerdict = 'PASS' | 'FAIL';
export type DataOrigin = 'real-repo-data' | 'synthetic-demo';

export interface VlmScoreTriple {
  realism: [number, number];
  fidelity: [number, number];
  layout: [number, number];
}

export interface EvalModelSummary {
  passRatePct: number;
  passedCases: number;
  totalCases: number;
  criticalErrors: number;
  avgLatencySec: number | null;
  latencyNote: string;
  costPerUnit: number;
  costDisplay: string;
  notes: string;
}

export interface EvalModel {
  id: string;
  name: string;
  licence: string;
  licenceType: string;
  summary: EvalModelSummary;
  vlmScores?: VlmScoreTriple;
}

export interface EvalCaseResult {
  verdict: EvalVerdict;
  criticalError: string | null;
  latencySec: number | null;
  imageKey?: string;
  scores?: VlmScoreTriple;
  outputSummary: string;
  evaluatorNote: string;
}

export interface EvalCase {
  id: string;
  title: string;
  category: string;
  input: {
    summary?: string;
    originalImage?: string;
    sceneImage?: string;
    constraints?: string;
    sender?: string;
    subject?: string;
    body?: string;
  };
  expected: string;
  results: Record<string, EvalCaseResult>;
}

export interface EvalSuite {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  dataOrigin: DataOrigin;
  dataBadge: string;
  costUnit: string;
  methodologyNotes: string[];
  models: EvalModel[];
  cases: EvalCase[];
}

export interface EvalDataset {
  version: string;
  updatedAt: string;
  suites: EvalSuite[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

export function validateEvalDataset(raw: unknown): string[] {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') return ['Dataset must be an object'];
  const data = raw as EvalDataset;

  if (!data.version || typeof data.version !== 'string') errors.push('Missing top-level version');
  if (!data.updatedAt || typeof data.updatedAt !== 'string') errors.push('Missing top-level updatedAt');
  if (!Array.isArray(data.suites) || data.suites.length === 0) {
    errors.push('Dataset must include at least one suite');
    return errors;
  }

  const serialized = JSON.stringify(data);
  if (/[\u2010-\u2015\u2212]/.test(serialized)) {
    errors.push('Dataset contains non-plain hyphens (use plain ASCII "-" only)');
  }
  if (/nordvent|\bn8n\b|emagine|klarvia/i.test(serialized)) {
    errors.push('Dataset contains prohibited company or tool name');
  }
  if (/[\w.]+@[\w-]+\.\w+/.test(serialized)) {
    errors.push('Dataset contains an email address');
  }

  const suiteIds = new Set<string>();
  for (const suite of data.suites) {
    if (!suite.id || suiteIds.has(suite.id)) errors.push(`Duplicate or missing suite id: ${suite.id}`);
    suiteIds.add(suite.id);
    if (!['real-repo-data', 'synthetic-demo'].includes(suite.dataOrigin)) {
      errors.push(`${suite.id}: invalid dataOrigin "${suite.dataOrigin}"`);
    }
    if (!Array.isArray(suite.models) || suite.models.length === 0) {
      errors.push(`${suite.id}: must define at least one model`);
      continue;
    }
    if (!Array.isArray(suite.cases) || suite.cases.length === 0) {
      errors.push(`${suite.id}: must define at least one case`);
      continue;
    }

    const modelIds = suite.models.map((m) => m.id);
    if (new Set(modelIds).size !== modelIds.length) {
      errors.push(`${suite.id}: duplicate model ids`);
    }

    const caseIds = new Set<string>();
    for (const c of suite.cases) {
      if (!c.id || caseIds.has(c.id)) errors.push(`${suite.id}: duplicate or missing case id "${c.id}"`);
      caseIds.add(c.id);
      if (!c.title || !c.category || !c.expected) {
        errors.push(`${suite.id}/${c.id}: missing title, category, or expected`);
      }
      for (const modelId of modelIds) {
        const res = c.results?.[modelId];
        if (!res) {
          errors.push(`${suite.id}/${c.id}: missing result for model "${modelId}"`);
          continue;
        }
        if (res.verdict !== 'PASS' && res.verdict !== 'FAIL') {
          errors.push(`${suite.id}/${c.id}/${modelId}: invalid verdict "${res.verdict}"`);
        }
        if (res.criticalError !== null && (typeof res.criticalError !== 'string' || !res.criticalError.trim())) {
          errors.push(`${suite.id}/${c.id}/${modelId}: criticalError must be null or non-empty string`);
        }
        if (res.criticalError && res.verdict !== 'FAIL') {
          errors.push(`${suite.id}/${c.id}/${modelId}: criticalError set on non-FAIL verdict`);
        }
        if (!res.outputSummary || !res.evaluatorNote) {
          errors.push(`${suite.id}/${c.id}/${modelId}: missing outputSummary or evaluatorNote`);
        }
      }
    }

    for (const model of suite.models) {
      const results = suite.cases.map((c) => c.results[model.id]).filter(Boolean);
      const total = suite.cases.length;
      const passed = results.filter((r) => r.verdict === 'PASS').length;
      const expectedRate = round1((passed / total) * 100);
      const critical = results.filter((r) => r.criticalError !== null).length;

      if (model.summary.totalCases !== total) {
        errors.push(`${suite.id}/${model.id}: totalCases ${model.summary.totalCases} !== ${total}`);
      }
      if (model.summary.passedCases !== passed) {
        errors.push(`${suite.id}/${model.id}: passedCases ${model.summary.passedCases} !== ${passed}`);
      }
      if (model.summary.passRatePct !== expectedRate) {
        errors.push(`${suite.id}/${model.id}: passRatePct ${model.summary.passRatePct} !== ${expectedRate}`);
      }
      if (model.summary.criticalErrors !== critical) {
        errors.push(`${suite.id}/${model.id}: criticalErrors ${model.summary.criticalErrors} !== ${critical}`);
      }

      const latencies = results.map((r) => r.latencySec).filter((v): v is number => typeof v === 'number');
      if (latencies.length > 0) {
        const expectedLatency = round1(latencies.reduce((a, b) => a + b, 0) / latencies.length);
        if (model.summary.avgLatencySec !== expectedLatency) {
          errors.push(`${suite.id}/${model.id}: avgLatencySec ${model.summary.avgLatencySec} !== ${expectedLatency}`);
        }
      } else if (model.summary.avgLatencySec !== null) {
        errors.push(`${suite.id}/${model.id}: avgLatencySec should be null when no per-case latencies exist`);
      }

      if (model.vlmScores) {
        for (const dim of ['realism', 'fidelity', 'layout'] as const) {
          for (const judgeIdx of [0, 1] as const) {
            const vals = results.map((r) => r.scores?.[dim]?.[judgeIdx]).filter((v): v is number => typeof v === 'number');
            if (vals.length !== total) {
              errors.push(`${suite.id}/${model.id}: missing per-case ${dim}[${judgeIdx}] scores`);
              continue;
            }
            const mean = round2(vals.reduce((a, b) => a + b, 0) / total);
            if (mean !== model.vlmScores[dim][judgeIdx]) {
              errors.push(`${suite.id}/${model.id}: ${dim}[${judgeIdx}] mean ${mean} !== ${model.vlmScores[dim][judgeIdx]}`);
            }
          }
        }
      }
    }
  }

  return errors;
}
