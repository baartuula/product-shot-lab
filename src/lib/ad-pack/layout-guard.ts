import type {
  AdFormatSpec,
  CandidateZone,
  ImagePlacement,
  LayoutGuardInput,
  LayoutGuardResult,
  NormalizedRect,
  Rect,
  Rgb,
  ZoneBackground,
  ZoneId,
} from './types.ts';

const INK_RGB: Rgb = { r: 31, g: 23, b: 18 };
const WHITE_RGB: Rgb = { r: 255, g: 255, b: 255 };
const MUTED_ON_DARK_HEX = '#ede4dc';
const MUTED_ON_LIGHT_HEX = '#4a4039';
const MUTED_ON_DARK_RGB: Rgb = { r: 237, g: 228, b: 220 };
const MUTED_ON_LIGHT_RGB: Rgb = { r: 74, g: 64, b: 57 };
const DARK_SCRIM_RGB: Rgb = { r: 22, g: 17, b: 14 };
const LIGHT_SCRIM_RGB: Rgb = { r: 255, g: 252, b: 248 };
const DARK_SCRIM_ALPHA = 0.88;
const LIGHT_SCRIM_ALPHA = 0.92;

export const WCAG_AA_NORMAL = 4.5;

export function hexToRgb(hex: string): Rgb {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 64, g: 56, b: 50 };
  }
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

function linearize(channel: number): number {
  const s = Math.max(0, Math.min(255, channel)) / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG 2.1 relative luminance (0..1). */
export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * linearize(rgb.r) + 0.7152 * linearize(rgb.g) + 0.0722 * linearize(rgb.b);
}

/** WCAG 2.1 contrast ratio (1..21). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function blendRgbaOverRgb(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  const a = Math.max(0, Math.min(1, alpha));
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
  };
}

export function intersectionArea(a: Rect, b: Rect): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 <= x1 || y2 <= y1) return 0;
  return (x2 - x1) * (y2 - y1);
}

/** Fraction of `subject` area covered by `obstacle` (0..1). */
export function overlapRatio(subject: Rect, obstacle: Rect): number {
  const area = subject.width * subject.height;
  if (area <= 0) return 0;
  return intersectionArea(subject, obstacle) / area;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Deterministic placement of a source product photo inside a target ad canvas.
 * - Close aspect ratios (<= 1.35x difference) use a product-centered cover crop.
 * - Taller targets (e.g. 1:1 photo into 4:5 or 9:16) place the photo cleanly in the
 *   lower-middle frame over a colour-matched backdrop so headline & CTA sit in clear space.
 * - Wider targets (e.g. 9:16 photo into 1:1) center the photo horizontally with clean side
 *   margins so the bottle/product is never cropped.
 */
export function computeImagePlacement(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  normalizedProductBox: NormalizedRect,
): ImagePlacement {
  const srcRatio = srcWidth / srcHeight;
  const targetRatio = targetWidth / targetHeight;
  const ratioDiff = Math.max(srcRatio / targetRatio, targetRatio / srcRatio);

  if (ratioDiff <= 1.15) {
    let cropW = srcWidth;
    let cropH = srcHeight;
    if (srcRatio > targetRatio) {
      cropW = srcHeight * targetRatio;
    } else {
      cropH = srcWidth / targetRatio;
    }

    const prodCenterX = (normalizedProductBox.x + normalizedProductBox.width / 2) * srcWidth;
    const prodCenterY = (normalizedProductBox.y + normalizedProductBox.height / 2) * srcHeight;
    const cropX = clamp(prodCenterX - cropW / 2, 0, srcWidth - cropW);
    const cropY = clamp(prodCenterY - cropH / 2, 0, srcHeight - cropH);

    const scaleX = targetWidth / cropW;
    const scaleY = targetHeight / cropH;
    const px = (normalizedProductBox.x * srcWidth - cropX) * scaleX;
    const py = (normalizedProductBox.y * srcHeight - cropY) * scaleY;
    const pw = normalizedProductBox.width * srcWidth * scaleX;
    const ph = normalizedProductBox.height * srcHeight * scaleY;

    return {
      mode: 'cover',
      cropRect: { x: Math.round(cropX), y: Math.round(cropY), width: Math.round(cropW), height: Math.round(cropH) },
      drawRect: { x: 0, y: 0, width: targetWidth, height: targetHeight },
      productBox: {
        x: Math.round(clamp(px, 0, targetWidth)),
        y: Math.round(clamp(py, 0, targetHeight)),
        width: Math.round(clamp(pw, 0, targetWidth - Math.max(0, px))),
        height: Math.round(clamp(ph, 0, targetHeight - Math.max(0, py))),
      },
    };
  }

  // Framed editorial placement when source and target aspect ratios diverge.
  if (targetRatio < srcRatio) {
    // Target is taller than source (e.g. 1:1 photo in 4:5 or 9:16): place photo cleanly below top safe area.
    const drawW = targetWidth;
    const drawH = Math.round(drawW / srcRatio);
    const headroom = targetHeight - drawH;
    const drawY =
      headroom >= 400
        ? Math.round(clamp(targetHeight * 0.34, 600, targetHeight - drawH - 180))
        : Math.max(0, headroom);
    const scale = drawW / srcWidth;
    return {
      mode: 'framed',
      cropRect: { x: 0, y: 0, width: srcWidth, height: srcHeight },
      drawRect: { x: 0, y: drawY, width: drawW, height: drawH },
      productBox: {
        x: Math.round(normalizedProductBox.x * srcWidth * scale),
        y: Math.round(drawY + normalizedProductBox.y * srcHeight * scale),
        width: Math.round(normalizedProductBox.width * srcWidth * scale),
        height: Math.round(normalizedProductBox.height * srcHeight * scale),
      },
    };
  }

  // Target is wider than source (e.g. 9:16 oil bottle in 1:1 or 4:5): place photo on the right
  // so left column stays open for copy and CTA.
  const drawH = targetHeight;
  const drawW = Math.round(drawH * srcRatio);
  const drawX = targetWidth - drawW;
  const scale = drawH / srcHeight;
  return {
    mode: 'framed',
    cropRect: { x: 0, y: 0, width: srcWidth, height: srcHeight },
    drawRect: { x: drawX, y: 0, width: drawW, height: drawH },
    productBox: {
      x: Math.round(drawX + normalizedProductBox.x * srcWidth * scale),
      y: Math.round(normalizedProductBox.y * srcHeight * scale),
      width: Math.round(normalizedProductBox.width * srcWidth * scale),
      height: Math.round(normalizedProductBox.height * srcHeight * scale),
    },
  };
}

/** Deterministic candidate text + CTA zones respecting Meta/IG safe margins. */
export function buildCandidateZones(format: AdFormatSpec): CandidateZone[] {
  const { width: W, height: H, safeInsetTop: top, safeInsetBottom: bottom, safeInsetSide: side } = format;
  const innerW = W - side * 2;
  const barH = format.id === '9:16' ? 310 : format.id === '4:5' ? 248 : 240;
  const ctaW = 300;
  const ctaH = 68;
  const colW = Math.round(innerW * 0.40);
  const colH = format.id === '1:1' ? 410 : 430;

  const makeBar = (id: 'top-bar' | 'bottom-bar', y: number): CandidateZone => ({
    id,
    panelBox: { x: side, y, width: innerW, height: barH },
    textBox: { x: side + 28, y: y + 24, width: innerW - 56, height: barH - ctaH - 56 },
    ctaBox: { x: side + 28, y: y + barH - ctaH - 22, width: ctaW, height: ctaH },
  });

  const makeCorner = (
    id: 'top-left' | 'bottom-left' | 'top-right' | 'bottom-right',
    x: number,
    y: number,
  ): CandidateZone => ({
    id,
    panelBox: { x, y, width: colW, height: colH },
    textBox: { x: x + 24, y: y + 24, width: colW - 48, height: colH - ctaH - 56 },
    ctaBox: { x: x + 24, y: y + colH - ctaH - 22, width: Math.min(ctaW, colW - 48), height: ctaH },
  });

  return [
    makeBar('top-bar', top),
    makeBar('bottom-bar', H - bottom - barH),
    makeCorner('top-left', side, top),
    makeCorner('bottom-left', side, H - bottom - colH),
    makeCorner('top-right', W - side - colW, top),
    makeCorner('bottom-right', W - side - colW, H - bottom - colH),
  ];
}

function zoneOrder(preferred: ZoneId): ZoneId[] {
  const all: ZoneId[] = ['top-bar', 'bottom-bar', 'top-left', 'bottom-left', 'top-right', 'bottom-right'];
  return [preferred, ...all.filter((z) => z !== preferred)];
}

interface EvaluatedCandidate {
  zone: CandidateZone;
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
}

function normalizeTiles(bg: ZoneBackground | undefined, fallback: Rgb): Rgb[] {
  if (!bg) return [fallback];
  if (Array.isArray(bg)) return bg.length > 0 ? bg : [fallback];
  return [bg];
}

function minContrastAcrossTiles(fg: Rgb, tiles: Rgb[]): number {
  let lowest = Number.POSITIVE_INFINITY;
  for (const bg of tiles) {
    const ratio = contrastRatio(fg, bg);
    if (ratio < lowest) lowest = ratio;
  }
  return Number.isFinite(lowest) ? lowest : 1;
}

function evaluateCandidate(
  zone: CandidateZone,
  productBox: Rect,
  tiles: Rgb[],
  allowScrim: boolean,
): EvaluatedCandidate {
  const textOverlapRatio = overlapRatio(zone.textBox, productBox);
  const ctaOverlapRatio = overlapRatio(zone.ctaBox, productBox);
  const maxOverlapRatio = Math.max(textOverlapRatio, ctaOverlapRatio);

  const whitePrimaryMin = minContrastAcrossTiles(WHITE_RGB, tiles);
  const whiteMutedMin = minContrastAcrossTiles(MUTED_ON_DARK_RGB, tiles);
  const whiteWorst = Math.min(whitePrimaryMin, whiteMutedMin);

  const inkPrimaryMin = minContrastAcrossTiles(INK_RGB, tiles);
  const inkMutedMin = minContrastAcrossTiles(MUTED_ON_LIGHT_RGB, tiles);
  const inkWorst = Math.min(inkPrimaryMin, inkMutedMin);

  const preferWhite = whiteWorst >= inkWorst;
  const rawContrastRatio = Math.max(whiteWorst, inkWorst);

  let scrimApplied = false;
  let effectiveContrastRatio = rawContrastRatio;
  let mutedContrastRatio = preferWhite ? whiteMutedMin : inkMutedMin;
  let textColor = preferWhite ? '#ffffff' : '#1f1712';
  let mutedColor = preferWhite ? MUTED_ON_DARK_HEX : MUTED_ON_LIGHT_HEX;
  let scrimColor: string | null = null;
  let ctaBg = preferWhite ? '#ffffff' : '#1f1712';
  let ctaText = preferWhite ? '#1f1712' : '#ffffff';

  if (rawContrastRatio < WCAG_AA_NORMAL && allowScrim) {
    const darkBlendedTiles = tiles.map((bg) => blendRgbaOverRgb(DARK_SCRIM_RGB, DARK_SCRIM_ALPHA, bg));
    const lightBlendedTiles = tiles.map((bg) => blendRgbaOverRgb(LIGHT_SCRIM_RGB, LIGHT_SCRIM_ALPHA, bg));

    const darkPrimaryMin = minContrastAcrossTiles(WHITE_RGB, darkBlendedTiles);
    const darkMutedMin = minContrastAcrossTiles(MUTED_ON_DARK_RGB, darkBlendedTiles);
    const darkWorst = Math.min(darkPrimaryMin, darkMutedMin);

    const lightPrimaryMin = minContrastAcrossTiles(INK_RGB, lightBlendedTiles);
    const lightMutedMin = minContrastAcrossTiles(MUTED_ON_LIGHT_RGB, lightBlendedTiles);
    const lightWorst = Math.min(lightPrimaryMin, lightMutedMin);

    scrimApplied = true;
    if (darkWorst >= lightWorst) {
      effectiveContrastRatio = darkWorst;
      mutedContrastRatio = darkMutedMin;
      textColor = '#ffffff';
      mutedColor = MUTED_ON_DARK_HEX;
      scrimColor = `rgba(${DARK_SCRIM_RGB.r}, ${DARK_SCRIM_RGB.g}, ${DARK_SCRIM_RGB.b}, ${DARK_SCRIM_ALPHA})`;
      ctaBg = '#ffffff';
      ctaText = '#1f1712';
    } else {
      effectiveContrastRatio = lightWorst;
      mutedContrastRatio = lightMutedMin;
      textColor = '#1f1712';
      mutedColor = MUTED_ON_LIGHT_HEX;
      scrimColor = `rgba(${LIGHT_SCRIM_RGB.r}, ${LIGHT_SCRIM_RGB.g}, ${LIGHT_SCRIM_RGB.b}, ${LIGHT_SCRIM_ALPHA})`;
      ctaBg = '#1f1712';
      ctaText = '#ffffff';
    }
  }

  const ctaContrastRatio = contrastRatio(hexToRgb(ctaText), hexToRgb(ctaBg));
  const wcagAaPass =
    effectiveContrastRatio >= WCAG_AA_NORMAL &&
    mutedContrastRatio >= WCAG_AA_NORMAL &&
    ctaContrastRatio >= WCAG_AA_NORMAL;

  return {
    zone,
    textOverlapRatio,
    ctaOverlapRatio,
    maxOverlapRatio,
    rawContrastRatio,
    effectiveContrastRatio,
    mutedContrastRatio,
    ctaContrastRatio,
    wcagAaPass,
    scrimApplied,
    textColor,
    mutedColor,
    scrimColor,
    ctaBg,
    ctaText,
  };
}

/**
 * Automated Layout Guard:
 * 1. Checks textBox and ctaBox against the product bounding box.
 * 2. Checks WCAG AA contrast (>= 4.5:1) for BOTH primary text and muted text across all local tiles in the zone.
 * 3. Automatically applies a uniform scrim when any local tile drops below 4.5:1, and relocates to a clear safe zone on collision.
 * 4. Emits an explicit warning on unresolved collision/contrast, or `unverified` for custom uploads without a product mask.
 */
export function evaluateLayoutGuard(input: LayoutGuardInput): LayoutGuardResult {
  const preferredZone = input.preferredZone ?? input.format.preferredZone;
  const allowScrim = input.allowScrim ?? true;
  const productMaskVerified = input.productMaskVerified ?? true;
  const maxAllowedOverlap = input.maxAllowedOverlap ?? 0.01;
  const fallbackRgb = hexToRgb(input.backdropHex);

  const zones = buildCandidateZones(input.format);
  const byId = new Map<ZoneId, CandidateZone>(zones.map((z) => [z.id, z]));
  const orderedIds = zoneOrder(preferredZone);

  const evaluated = orderedIds
    .map((id) => byId.get(id))
    .filter((z): z is CandidateZone => Boolean(z))
    .map((zone) =>
      evaluateCandidate(
        zone,
        input.productBox,
        normalizeTiles(input.zoneBackgrounds?.[zone.id], fallbackRgb),
        allowScrim,
      ),
    );

  const overlapLimit = maxAllowedOverlap + 1e-9;

  // First try: collision-free AND WCAG AA passing, preserving priority order.
  const clearAndReadable = evaluated.find(
    (c) => c.maxOverlapRatio <= overlapLimit && c.wcagAaPass,
  );

  // Second try: collision-free even if contrast failed (e.g. scrim disabled).
  const clearOnly = evaluated.find((c) => c.maxOverlapRatio <= overlapLimit);

  // Fallback: minimum overlap ratio, breaking ties by higher effective contrast.
  const bestFallback = [...evaluated].sort((a, b) => {
    if (Math.abs(a.maxOverlapRatio - b.maxOverlapRatio) > 0.005) {
      return a.maxOverlapRatio - b.maxOverlapRatio;
    }
    return b.effectiveContrastRatio - a.effectiveContrastRatio;
  })[0]!;

  const chosen = clearAndReadable ?? clearOnly ?? bestFallback;
  const relocated = chosen.zone.id !== preferredZone;
  const warnings: string[] = [];

  if (productMaskVerified && chosen.maxOverlapRatio > overlapLimit) {
    warnings.push(
      `Text/CTA overlaps product box by ${Math.round(chosen.maxOverlapRatio * 100)}% even after checking all ${evaluated.length} safe zones.`,
    );
  }
  if (!chosen.wcagAaPass) {
    warnings.push(
      `Contrast ${chosen.effectiveContrastRatio.toFixed(2)}:1 (muted ${chosen.mutedContrastRatio.toFixed(2)}:1) is below WCAG AA (${WCAG_AA_NORMAL}:1).`,
    );
  }

  let status: LayoutGuardResult['status'] = 'ok';
  let summary = `Clear in ${chosen.zone.id} (${chosen.effectiveContrastRatio.toFixed(1)}:1 WCAG AA${chosen.scrimApplied ? ', scrim applied' : ''}).`;

  if (warnings.length > 0) {
    status = 'warning';
    summary = warnings.join(' ');
  } else if (!productMaskVerified) {
    status = 'unverified';
    summary = `Custom upload - verify product clearance manually (${chosen.effectiveContrastRatio.toFixed(1)}:1 WCAG AA${chosen.scrimApplied ? ', scrim applied' : ''}).`;
  } else if (relocated) {
    status = 'relocated';
    summary = `Moved from ${preferredZone} to ${chosen.zone.id} to avoid product overlap (${chosen.effectiveContrastRatio.toFixed(1)}:1 WCAG AA).`;
  }

  return {
    status,
    preferredZone,
    selectedZone: chosen.zone.id,
    relocated,
    productMaskVerified,
    textBox: chosen.zone.textBox,
    ctaBox: chosen.zone.ctaBox,
    panelBox: chosen.zone.panelBox,
    productBox: input.productBox,
    textOverlapRatio: chosen.textOverlapRatio,
    ctaOverlapRatio: chosen.ctaOverlapRatio,
    maxOverlapRatio: chosen.maxOverlapRatio,
    rawContrastRatio: Number(chosen.rawContrastRatio.toFixed(2)),
    effectiveContrastRatio: Number(chosen.effectiveContrastRatio.toFixed(2)),
    mutedContrastRatio: Number(chosen.mutedContrastRatio.toFixed(2)),
    ctaContrastRatio: Number(chosen.ctaContrastRatio.toFixed(2)),
    wcagAaPass: chosen.wcagAaPass,
    scrimApplied: chosen.scrimApplied,
    textColor: chosen.textColor,
    mutedColor: chosen.mutedColor,
    scrimColor: chosen.scrimColor,
    ctaBg: chosen.ctaBg,
    ctaText: chosen.ctaText,
    warnings,
    summary,
  };
}
