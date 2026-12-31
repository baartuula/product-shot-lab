import { AD_ANGLES, buildAllCopyVariants } from './copy.ts';
import { calculatePackCost } from './cost.ts';
import { computeImagePlacement, evaluateLayoutGuard, hexToRgb } from './layout-guard.ts';
import { AD_FORMATS, getPreset } from './presets.ts';
import type {
  AdAngleId,
  AdCopy,
  AdFormatId,
  AdFormatSpec,
  AdLang,
  AdProductPreset,
  CostMode,
  ImagePlacement,
  LayoutGuardResult,
  NormalizedRect,
  PackCostBreakdown,
  Rgb,
  ZoneBackground,
  ZoneId,
} from './types.ts';

export * from './types.ts';
export * from './layout-guard.ts';
export * from './cost.ts';
export * from './copy.ts';
export * from './presets.ts';
export * from './svg.ts';

export interface FormatPackPlan {
  format: AdFormatSpec;
  placement: ImagePlacement;
  guard: LayoutGuardResult;
  copyByAngle: Record<AdAngleId, AdCopy>;
}

export interface AdPackPlan {
  preset: AdProductPreset;
  lang: AdLang;
  benefit: string;
  formats: FormatPackPlan[];
  cost: PackCostBreakdown;
}

export interface BuildAdPackOptions {
  productId: string;
  lang?: AdLang;
  benefit?: string;
  costMode?: CostMode;
  usdPerCredit?: number;
  customSourceWidth?: number;
  customSourceHeight?: number;
  customProductBox?: NormalizedRect;
  productMaskVerified?: boolean;
  zoneBackgroundsByFormat?: Partial<Record<AdFormatId, Partial<Record<ZoneId, ZoneBackground>>>>;
}

export function buildAdPackPlan(options: BuildAdPackOptions): AdPackPlan {
  const preset = getPreset(options.productId);
  const lang = options.lang ?? 'en';
  const benefit =
    options.benefit?.trim() || (lang === 'pl' ? preset.defaultBenefitPl : preset.defaultBenefitEn);
  const srcW = options.customSourceWidth ?? preset.sourceWidth;
  const srcH = options.customSourceHeight ?? preset.sourceHeight;
  const productBox = options.customProductBox ?? preset.productBox;
  const copyByAngle = buildAllCopyVariants(preset, lang, benefit);

  const fallbackZoneBgs: Partial<Record<ZoneId, Rgb>> = {};
  for (const [zone, hex] of Object.entries(preset.zoneTones)) {
    if (hex) fallbackZoneBgs[zone as ZoneId] = hexToRgb(hex);
  }

  const formats: FormatPackPlan[] = AD_FORMATS.map((format) => {
    const placement = computeImagePlacement(srcW, srcH, format.width, format.height, productBox);
    const guard = evaluateLayoutGuard({
      format,
      productBox: placement.productBox,
      backdropHex: preset.backdropHex,
      zoneBackgrounds: options.zoneBackgroundsByFormat?.[format.id] ?? fallbackZoneBgs,
      allowScrim: true,
      productMaskVerified: options.productMaskVerified ?? true,
    });
    return { format, placement, guard, copyByAngle };
  });

  const cost = calculatePackCost({
    productId: preset.id,
    productName: lang === 'pl' ? preset.namePl : preset.name,
    basePhotoCredits: preset.baseCredits,
    basePhotoSeconds: preset.baseSeconds,
    mode: options.costMode ?? 'offline-reuse',
    formatsCount: AD_FORMATS.length,
    anglesCount: AD_ANGLES.length,
    usdPerCredit: options.usdPerCredit,
  });

  return { preset, lang, benefit, formats, cost };
}
