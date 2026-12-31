export type AdFormatId = '1:1' | '4:5' | '9:16';
export type AdAngleId = 'pain' | 'outcome' | 'proof';
export type AdLang = 'en' | 'pl';
export type ZoneId =
  | 'top-bar'
  | 'bottom-bar'
  | 'top-left'
  | 'bottom-left'
  | 'top-right'
  | 'bottom-right';

export type CostMode = 'offline-reuse' | 'cloud-base' | 'local-mac';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Single RGB or a grid of local tile RGBs sampled across a zone. */
export type ZoneBackground = Rgb | Rgb[];

export interface AdFormatSpec {
  id: AdFormatId;
  label: string;
  channel: string;
  width: number;
  height: number;
  safeInsetTop: number;
  safeInsetBottom: number;
  safeInsetSide: number;
  preferredZone: ZoneId;
}

export interface AdCopy {
  angle: AdAngleId;
  angleLabel: string;
  badge: string;
  headline: string;
  body: string;
  cta: string;
}

export interface AdProductPreset {
  id: 'coffee' | 'oil' | 'lamp';
  name: string;
  namePl: string;
  assetFile: string;
  sourceWidth: number;
  sourceHeight: number;
  /** Normalized bounding box of the main product inside the source photo. */
  productBox: NormalizedRect;
  backdropHex: string;
  /** Representative zone background RGBs (used when raw image sampling is unavailable). */
  zoneTones: Partial<Record<ZoneId, string>>;
  baseCredits: number;
  baseSeconds: number;
  defaultBenefitEn: string;
  defaultBenefitPl: string;
  proofFactEn: string;
  proofFactPl: string;
  painHookEn: string;
  painHookPl: string;
  outcomeHookEn: string;
  outcomeHookPl: string;
  proofHookEn: string;
  proofHookPl: string;
  ctaEn: Record<AdAngleId, string>;
  ctaPl: Record<AdAngleId, string>;
}

export interface ImagePlacement {
  mode: 'cover' | 'framed';
  /** Portion of the source image to read (in source pixels). */
  cropRect: Rect;
  /** Destination rectangle on the target canvas (in canvas pixels). */
  drawRect: Rect;
  /** Transformed product bounding box on the target canvas (in canvas pixels). */
  productBox: Rect;
}

export interface CandidateZone {
  id: ZoneId;
  textBox: Rect;
  ctaBox: Rect;
  panelBox: Rect;
}

export interface LayoutGuardInput {
  format: AdFormatSpec;
  productBox: Rect;
  backdropHex: string;
  zoneBackgrounds?: Partial<Record<ZoneId, ZoneBackground>>;
  allowScrim?: boolean;
  /** False for custom uploads without a verified product mask/bounding box. */
  productMaskVerified?: boolean;
  /** Optional override for the preferred zone (defaults to format.preferredZone). */
  preferredZone?: ZoneId;
  /** Maximum allowed overlap ratio before triggering relocation/warning (default 0.01). */
  maxAllowedOverlap?: number;
}

export interface LayoutGuardResult {
  status: 'ok' | 'relocated' | 'unverified' | 'warning';
  preferredZone: ZoneId;
  selectedZone: ZoneId;
  relocated: boolean;
  productMaskVerified: boolean;
  textBox: Rect;
  ctaBox: Rect;
  panelBox: Rect;
  productBox: Rect;
  textOverlapRatio: number;
  ctaOverlapRatio: number;
  maxOverlapRatio: number;
  rawContrastRatio: number;
  effectiveContrastRatio: number;
  mutedContrastRatio: number;
  ctaContrastRatio: number;
  wcagAaPass: boolean;
  scrimApplied: boolean;
  textColor: string;
  mutedColor: string;
  scrimColor: string | null;
  ctaBg: string;
  ctaText: string;
  warnings: string[];
  summary: string;
}

export interface CostLineItem {
  id: string;
  label: string;
  detail: string;
  credits: number;
  usd: number;
}

export interface PackCostBreakdown {
  mode: CostMode;
  productId: string;
  productName: string;
  usdPerCredit: number;
  formatsCount: number;
  anglesCount: number;
  creativeCount: number;
  items: CostLineItem[];
  totalCredits: number;
  totalUsd: number;
  creditsPerCreative: number;
  usdPerCreative: number;
  note: string;
}
