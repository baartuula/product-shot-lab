import type { AdCopy, AdFormatSpec, LayoutGuardResult, Rect } from './types.ts';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function splitLongToken(token: string, maxChars: number): string[] {
  if (token.length <= maxChars) return [token];
  const parts: string[] = [];
  for (let i = 0; i < token.length; i += maxChars) {
    parts.push(token.slice(i, i + maxChars));
  }
  return parts;
}

/**
 * Deterministic word-wrap by character budget per line.
 * Hard-splits unspaced tokens longer than `maxCharsPerLine` and strictly enforces
 * both `maxLines` and `maxCharsPerLine` on every returned line.
 */
export function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const limit = Math.max(4, Math.floor(maxCharsPerLine));
  if (maxLines <= 0) return [];

  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];

  const words: string[] = [];
  for (const w of rawWords) {
    words.push(...splitLongToken(w, limit));
  }

  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= limit) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = word;
    } else {
      const remaining = current ? `${current} ${words.slice(i).join(' ')}` : words.slice(i).join(' ');
      current =
        remaining.length > limit
          ? `${remaining.slice(0, Math.max(1, limit - 3)).trimEnd()}...`
          : remaining;
      break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

export interface CopyTextLayout {
  headlineSize: number;
  bodySize: number;
  badgeY: number;
  headlineStartY: number;
  headlineStep: number;
  headlineLines: string[];
  bodyStartY: number;
  bodyStep: number;
  bodyLines: string[];
  clipBox: Rect;
  lastLineBottomY: number;
}

/**
 * Computes line wrapping and vertical coordinates guaranteed to fit inside `textBox`
 * and strictly above `ctaBox` (with a 12 px clearance gap).
 */
export function computeCopyTextLayout(copy: AdCopy, textBox: Rect, ctaBox: Rect): CopyTextLayout {
  const isNarrow = textBox.width < 520;
  const headlineSize = isNarrow ? 34 : 44;
  const bodySize = isNarrow ? 20 : 24;
  // Conservative character width budget (0.64 em) so wide glyphs like 'W' stay inside textBox.
  const headlineChars = Math.max(10, Math.floor(textBox.width / (headlineSize * 0.64)));
  const bodyChars = Math.max(16, Math.floor(textBox.width / (bodySize * 0.60)));

  const safeBottom = Math.min(textBox.y + textBox.height, ctaBox.y - 12);
  const badgeY = textBox.y + 16;
  const headlineStartY = textBox.y + 52;
  const headlineStep = Math.round(headlineSize * 1.1);
  const headlineDesc = Math.round(headlineSize * 0.25);

  const maxHeadlineByHeight = Math.max(
    1,
    Math.floor((safeBottom - headlineDesc - headlineStartY) / headlineStep) + 1,
  );
  const headlineMaxLines = Math.min(isNarrow ? 3 : 2, maxHeadlineByHeight);
  const headlineLines = wrapText(copy.headline, headlineChars, headlineMaxLines);

  const bodyStartY = headlineStartY + headlineLines.length * headlineStep + 6;
  const bodyStep = Math.round(bodySize * 1.24);
  const bodyDesc = Math.round(bodySize * 0.25);
  const bodyAvail = safeBottom - bodyDesc - bodyStartY;
  const maxBodyByHeight = bodyAvail >= 0 ? Math.floor(bodyAvail / bodyStep) + 1 : 0;
  const bodyMaxLines = Math.min(isNarrow ? 3 : 2, Math.max(0, maxBodyByHeight));
  const bodyLines = bodyMaxLines > 0 ? wrapText(copy.body, bodyChars, bodyMaxLines) : [];

  const lastLineBottomY =
    bodyLines.length > 0
      ? bodyStartY + (bodyLines.length - 1) * bodyStep + bodyDesc
      : headlineStartY + (headlineLines.length - 1) * headlineStep + headlineDesc;

  return {
    headlineSize,
    bodySize,
    badgeY,
    headlineStartY,
    headlineStep,
    headlineLines,
    bodyStartY,
    bodyStep,
    bodyLines,
    clipBox: {
      x: textBox.x,
      y: textBox.y,
      width: textBox.width,
      height: Math.max(0, safeBottom - textBox.y),
    },
    lastLineBottomY,
  };
}

export interface OverlaySvgOptions {
  format: AdFormatSpec;
  copy: AdCopy;
  guard: LayoutGuardResult;
  showBoxes?: boolean;
}

/**
 * Generates an exact target-sized SVG overlay for Sharp compositing.
 * Uses DejaVu Sans / Arial / sans-serif fallback so it renders crisply on headless Linux.
 */
export function renderAdOverlaySvg(options: OverlaySvgOptions): string {
  const { format, copy, guard, showBoxes = false } = options;
  const { panelBox, textBox, ctaBox, productBox } = guard;
  const layout = computeCopyTextLayout(copy, textBox, ctaBox);
  const clipId = `textbox-clip-${format.id.replace(':', 'x')}`;

  const scrimRect = guard.scrimColor
    ? `<rect x="${panelBox.x}" y="${panelBox.y}" width="${panelBox.width}" height="${panelBox.height}" rx="12" fill="${guard.scrimColor}" />`
    : '';

  const headlineTspans = layout.headlineLines
    .map(
      (line, idx) =>
        `<text x="${textBox.x}" y="${layout.headlineStartY + idx * layout.headlineStep}" fill="${guard.textColor}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="${layout.headlineSize}" font-weight="700">${escapeXml(line)}</text>`,
    )
    .join('\n    ');

  const bodyTspans = layout.bodyLines
    .map(
      (line, idx) =>
        `<text x="${textBox.x}" y="${layout.bodyStartY + idx * layout.bodyStep}" fill="${guard.mutedColor}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="${layout.bodySize}" font-weight="400">${escapeXml(line)}</text>`,
    )
    .join('\n    ');

  const ctaCenterX = ctaBox.x + ctaBox.width / 2;
  const ctaCenterY = ctaBox.y + ctaBox.height / 2 + 9;

  const debugOverlay = showBoxes
    ? `
  <rect x="${productBox.x}" y="${productBox.y}" width="${productBox.width}" height="${productBox.height}" fill="none" stroke="#bd8148" stroke-width="4" stroke-dasharray="12 8" />
  <rect x="${textBox.x}" y="${textBox.y}" width="${textBox.width}" height="${textBox.height}" fill="none" stroke="#22c55e" stroke-width="3" />
  <rect x="${ctaBox.x}" y="${ctaBox.y}" width="${ctaBox.width}" height="${ctaBox.height}" fill="none" stroke="#38bdf8" stroke-width="3" />`
    : '';

  const statusTag = `${format.id} | ${copy.badge} | ${guard.status.toUpperCase()} | ${guard.effectiveContrastRatio.toFixed(1)}:1`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${format.width}" height="${format.height}" viewBox="0 0 ${format.width} ${format.height}">
  <defs>
    <clipPath id="${clipId}">
      <rect x="${layout.clipBox.x}" y="${layout.clipBox.y}" width="${layout.clipBox.width}" height="${layout.clipBox.height}" />
    </clipPath>
  </defs>
  ${scrimRect}
  <g clip-path="url(#${clipId})">
    <text x="${textBox.x}" y="${layout.badgeY}" fill="${guard.mutedColor}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="18" font-weight="700" letter-spacing="2">${escapeXml(copy.badge)} - ${escapeXml(format.id)}</text>
    ${headlineTspans}
    ${bodyTspans}
  </g>
  <rect x="${ctaBox.x}" y="${ctaBox.y}" width="${ctaBox.width}" height="${ctaBox.height}" rx="8" fill="${guard.ctaBg}" />
  <text x="${ctaCenterX}" y="${ctaCenterY}" text-anchor="middle" fill="${guard.ctaText}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="25" font-weight="700">${escapeXml(copy.cta)}</text>
  <rect x="${format.safeInsetSide}" y="${format.height - 44}" width="440" height="28" rx="4" fill="rgba(31, 23, 18, 0.72)" />
  <text x="${format.safeInsetSide + 12}" y="${format.height - 25}" fill="#ffffff" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="15" font-weight="600">${escapeXml(statusTag)}</text>${debugOverlay}
</svg>`;
}
