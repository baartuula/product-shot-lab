import type { AdAngleId, AdCopy, AdLang, AdProductPreset } from './types.ts';

export const AD_ANGLES: AdAngleId[] = ['pain', 'outcome', 'proof'];

const ANGLE_LABELS: Record<AdLang, Record<AdAngleId, string>> = {
  en: {
    pain: 'Angle 1 - Pain',
    outcome: 'Angle 2 - Outcome',
    proof: 'Angle 3 - Proof',
  },
  pl: {
    pain: 'Kat 1 - Bol',
    outcome: 'Kat 2 - Efekt',
    proof: 'Kat 3 - Dowod',
  },
};

const ANGLE_BADGES: Record<AdLang, Record<AdAngleId, string>> = {
  en: {
    pain: 'PAIN',
    outcome: 'OUTCOME',
    proof: 'PROOF',
  },
  pl: {
    pain: 'BOL',
    outcome: 'EFEKT',
    proof: 'DOWOD',
  },
};

function cleanBenefit(raw: string, fallback: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ').replace(/[\u2010-\u2015\u2212]/g, '-');
  if (!trimmed) return fallback;
  return trimmed.length > 110 ? `${trimmed.slice(0, 107).trimEnd()}...` : trimmed;
}

export function buildAdCopy(
  preset: AdProductPreset,
  angle: AdAngleId,
  lang: AdLang,
  customBenefit?: string,
): AdCopy {
  const isPl = lang === 'pl';
  const benefit = cleanBenefit(
    customBenefit ?? '',
    isPl ? preset.defaultBenefitPl : preset.defaultBenefitEn,
  );
  const proof = isPl ? preset.proofFactPl : preset.proofFactEn;

  if (angle === 'pain') {
    return {
      angle,
      angleLabel: ANGLE_LABELS[lang].pain,
      badge: ANGLE_BADGES[lang].pain,
      headline: isPl ? preset.painHookPl : preset.painHookEn,
      body: benefit,
      cta: isPl ? preset.ctaPl.pain : preset.ctaEn.pain,
    };
  }

  if (angle === 'outcome') {
    return {
      angle,
      angleLabel: ANGLE_LABELS[lang].outcome,
      badge: ANGLE_BADGES[lang].outcome,
      headline: isPl ? preset.outcomeHookPl : preset.outcomeHookEn,
      body: benefit,
      cta: isPl ? preset.ctaPl.outcome : preset.ctaEn.outcome,
    };
  }

  return {
    angle,
    angleLabel: ANGLE_LABELS[lang].proof,
    badge: ANGLE_BADGES[lang].proof,
    headline: isPl ? preset.proofHookPl : preset.proofHookEn,
    body: `${proof}. ${benefit}`,
    cta: isPl ? preset.ctaPl.proof : preset.ctaEn.proof,
  };
}

export function buildAllCopyVariants(
  preset: AdProductPreset,
  lang: AdLang,
  customBenefit?: string,
): Record<AdAngleId, AdCopy> {
  return {
    pain: buildAdCopy(preset, 'pain', lang, customBenefit),
    outcome: buildAdCopy(preset, 'outcome', lang, customBenefit),
    proof: buildAdCopy(preset, 'proof', lang, customBenefit),
  };
}
