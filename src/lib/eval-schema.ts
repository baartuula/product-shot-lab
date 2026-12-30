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

const isScoreInRange = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 5;

const isScorePair = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && isScoreInRange(value[0]) && isScoreInRange(value[1]);

const validateScoreTriple = (triple: unknown, context: string, errors: string[]): boolean => {
  if (!triple || typeof triple !== 'object') {
    errors.push(`${context}: missing numeric 1-5 score triple`);
    return false;
  }
  let ok = true;
  for (const dim of ['realism', 'fidelity', 'layout'] as const) {
    const pair = (triple as Record<string, unknown>)[dim];
    if (!isScorePair(pair)) {
      errors.push(`${context}: ${dim} must be a numeric pair in range 1-5`);
      ok = false;
    }
  }
  return ok;
};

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
    if (!suite || typeof suite !== 'object') {
      errors.push('Suite entry must be an object');
      continue;
    }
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
      if (!c || typeof c !== 'object') {
        errors.push(`${suite.id}: case entry must be an object`);
        continue;
      }
      if (!c.id || caseIds.has(c.id)) errors.push(`${suite.id}: duplicate or missing case id "${c.id}"`);
      caseIds.add(c.id);
      if (!c.title || !c.category || !c.expected) {
        errors.push(`${suite.id}/${c.id}: missing title, category, or expected`);
      }
      if (!c.results || typeof c.results !== 'object') {
        errors.push(`${suite.id}/${c.id}: missing results object`);
        continue;
      }
      const isImageCase = Boolean(c.input?.originalImage || c.input?.sceneImage);
      for (const modelId of modelIds) {
        const res = c.results[modelId];
        if (!res || typeof res !== 'object') {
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
        if (isImageCase || res.imageKey) {
          validateScoreTriple(res.scores, `${suite.id}/${c.id}/${modelId}.scores`, errors);
        }
      }
    }

    for (const model of suite.models) {
      if (!model || typeof model !== 'object') {
        errors.push(`${suite.id}: model entry must be an object`);
        continue;
      }
      if (!model.name || !model.licence || !model.licenceType) {
        errors.push(`${suite.id}/${model.id}: missing name, licence, or licenceType`);
      }
      if (!model.summary || typeof model.summary !== 'object') {
        errors.push(`${suite.id}/${model.id}: missing summary object`);
        continue;
      }
      if (typeof model.summary.costDisplay !== 'string' || !model.summary.costDisplay.trim()) {
        errors.push(`${suite.id}/${model.id}: missing summary.costDisplay`);
      }
      if (typeof model.summary.latencyNote !== 'string' || !model.summary.latencyNote.trim()) {
        errors.push(`${suite.id}/${model.id}: missing summary.latencyNote`);
      }
      if (typeof model.summary.notes !== 'string' || !model.summary.notes.trim()) {
        errors.push(`${suite.id}/${model.id}: missing summary.notes`);
      }
      if (typeof model.summary.costPerUnit !== 'number' || !Number.isFinite(model.summary.costPerUnit)) {
        errors.push(`${suite.id}/${model.id}: invalid summary.costPerUnit`);
      }

      const results = suite.cases
        .map((c) => (c?.results && typeof c.results === 'object' ? c.results[model.id] : undefined))
        .filter((r): r is EvalCaseResult => Boolean(r && typeof r === 'object'));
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

      if (model.vlmScores !== undefined) {
        const vlmValid = validateScoreTriple(model.vlmScores, `${suite.id}/${model.id}.vlmScores`, errors);
        if (vlmValid) {
          for (const dim of ['realism', 'fidelity', 'layout'] as const) {
            for (const judgeIdx of [0, 1] as const) {
              const vals = results
                .map((r) => r.scores?.[dim]?.[judgeIdx])
                .filter((v): v is number => isScoreInRange(v));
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
  }

  return errors;
}
