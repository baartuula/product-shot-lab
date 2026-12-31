import type { CostLineItem, CostMode, PackCostBreakdown } from './types.ts';

/**
 * Reference conversion rate for illustrating USD alongside Comfy Cloud credits.
 * Kept explicit and configurable so the breakdown never hides assumptions.
 */
export const DEFAULT_USD_PER_CREDIT = 0.01;

export interface PackCostInput {
  productId: string;
  productName: string;
  /** Credits from src/data/work.ts for the cloud base photo job. */
  basePhotoCredits: number;
  basePhotoSeconds: number;
  mode: CostMode;
  formatsCount?: number;
  anglesCount?: number;
  usdPerCredit?: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Transparent pack cost calculator.
 * Uses measured Comfy Cloud credits from the repo when mode === 'cloud-base',
 * and 0 credits when reusing existing repo photos offline or running locally on MacBook.
 */
export function calculatePackCost(input: PackCostInput): PackCostBreakdown {
  const formatsCount = Math.max(1, input.formatsCount ?? 3);
  const anglesCount = Math.max(1, input.anglesCount ?? 3);
  const creativeCount = formatsCount * anglesCount;
  const usdPerCredit = Math.max(0, input.usdPerCredit ?? DEFAULT_USD_PER_CREDIT);

  let baseCredits = 0;
  let baseDetail = '';
  let note = '';

  if (input.mode === 'cloud-base') {
    baseCredits = Math.max(0, input.basePhotoCredits);
    baseDetail = `Measured FLUX 3 Klein job from repo (${input.basePhotoSeconds} s, 2 takes)`;
    note = `Includes the recorded Comfy Cloud base shot (${round2(baseCredits).toFixed(2)} credits). Format renders, copy angles and layout guard run locally at 0 credits. Reference USD rate: $${usdPerCredit.toFixed(2)}/credit.`;
  } else if (input.mode === 'local-mac') {
    baseCredits = 0;
    baseDetail = 'Local MacBook M3 Max (48 GB), about 12-13 min per image, 0 cloud credits';
    note = 'Local hardware run plus deterministic pack rendering and layout guard. Zero paid API or cloud credits spent.';
  } else {
    baseCredits = 0;
    baseDetail = 'Reuses the existing repo product photo offline (0 new generation calls)';
    note = 'Offline mode: reuses an existing product shot from the repo. Rendering 3 formats, 3 copy angles and layout QA costs 0 credits ($0.00).';
  }

  const items: CostLineItem[] = [
    {
      id: 'base-photo',
      label: 'Base product shot',
      detail: baseDetail,
      credits: round2(baseCredits),
      usd: round4(baseCredits * usdPerCredit),
    },
    {
      id: 'format-renders',
      label: `Format renders (${formatsCount} sizes)`,
      detail: 'Deterministic 1:1, 4:5 and 9:16 layout via Canvas / Sharp SVG -> PNG',
      credits: 0,
      usd: 0,
    },
    {
      id: 'copy-variants',
      label: `Ad copy variants (${anglesCount} angles)`,
      detail: 'Pain, Outcome and Proof copy templates (EN / PL), no LLM API call',
      credits: 0,
      usd: 0,
    },
    {
      id: 'layout-guard',
      label: 'Automated layout guard QA',
      detail: 'Product bounding-box collision check + WCAG AA contrast verification',
      credits: 0,
      usd: 0,
    },
  ];

  const totalCredits = round2(items.reduce((sum, item) => sum + item.credits, 0));
  const totalUsd = round4(totalCredits * usdPerCredit);

  return {
    mode: input.mode,
    productId: input.productId,
    productName: input.productName,
    usdPerCredit,
    formatsCount,
    anglesCount,
    creativeCount,
    items,
    totalCredits,
    totalUsd,
    creditsPerCreative: round4(totalCredits / creativeCount),
    usdPerCreative: round4(totalUsd / creativeCount),
    note,
  };
}
