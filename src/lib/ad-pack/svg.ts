import type { AdCopy, AdFormatSpec, LayoutGuardResult } from './types.ts';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Deterministic word-wrap by approximate character budget per line. */
export function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      lines.push(current);
      current = word;
    } else {
      const remaining = `${current} ${words.slice(i).join(' ')}`;
      current =
        remaining.length > maxCharsPerLine
          ? `${remaining.slice(0, Math.max(4, maxCharsPerLine - 3)).trimEnd()}...`
          : remaining;
      break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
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

  const isNarrow = textBox.width < 520;
  const headlineSize = isNarrow ? 36 : 46;
  const bodySize = isNarrow ? 21 : 25;
  const headlineChars = Math.max(14, Math.floor(textBox.width / (headlineSize * 0.54)));
  const bodyChars = Math.max(22, Math.floor(textBox.width / (bodySize * 0.52)));

  const headlineLines = wrapText(copy.headline, headlineChars, isNarrow ? 3 : 2);
  const bodyLines = wrapText(copy.body, bodyChars, isNarrow ? 3 : 2);

  const badgeY = textBox.y + 14;
  const headlineStartY = textBox.y + 54;
  const headlineStep = Math.round(headlineSize * 1.1);
  const bodyStartY = headlineStartY + headlineLines.length * headlineStep + 8;
  const bodyStep = Math.round(bodySize * 1.25);

  const scrimRect = guard.scrimColor
    ? `<rect x="${panelBox.x}" y="${panelBox.y}" width="${panelBox.width}" height="${panelBox.height}" rx="12" fill="${guard.scrimColor}" />`
    : '';

  const headlineTspans = headlineLines
    .map(
      (line, idx) =>
        `<text x="${textBox.x}" y="${headlineStartY + idx * headlineStep}" fill="${guard.textColor}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="${headlineSize}" font-weight="700">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

  const bodyTspans = bodyLines
    .map(
      (line, idx) =>
        `<text x="${textBox.x}" y="${bodyStartY + idx * bodyStep}" fill="${guard.mutedColor}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="${bodySize}" font-weight="400">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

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
  ${scrimRect}
  <text x="${textBox.x}" y="${badgeY}" fill="${guard.mutedColor}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="18" font-weight="700" letter-spacing="2">${escapeXml(copy.badge)} - ${escapeXml(format.id)}</text>
  ${headlineTspans}
  ${bodyTspans}
  <rect x="${ctaBox.x}" y="${ctaBox.y}" width="${ctaBox.width}" height="${ctaBox.height}" rx="8" fill="${guard.ctaBg}" />
  <text x="${ctaCenterX}" y="${ctaCenterY}" text-anchor="middle" fill="${guard.ctaText}" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="26" font-weight="700">${escapeXml(copy.cta)}</text>
  <rect x="${format.safeInsetSide}" y="${format.height - 44}" width="440" height="28" rx="4" fill="rgba(31, 23, 18, 0.72)" />
  <text x="${format.safeInsetSide + 12}" y="${format.height - 25}" fill="#ffffff" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="15" font-weight="600">${escapeXml(statusTag)}</text>${debugOverlay}
</svg>`;
}
