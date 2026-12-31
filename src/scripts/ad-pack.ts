import {
  AD_ANGLES,
  AD_FORMATS,
  buildAllCopyVariants,
  buildCandidateZones,
  calculatePackCost,
  computeCopyTextLayout,
  computeImagePlacement,
  evaluateLayoutGuard,
  getPreset,
  type AdAngleId,
  type AdCopy,
  type AdFormatId,
  type AdFormatSpec,
  type AdLang,
  type CostMode,
  type ImagePlacement,
  type LayoutGuardResult,
  type Rect,
  type Rgb,
  type ZoneId,
} from '../lib/ad-pack/index.ts';

function measureZoneTileRgbs(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  scale: number,
  maxW: number,
  maxH: number,
): Rgb[] {
  const x0 = Math.max(0, Math.min(maxW - 1, Math.floor(rect.x * scale)));
  const y0 = Math.max(0, Math.min(maxH - 1, Math.floor(rect.y * scale)));
  const w = Math.max(1, Math.min(maxW - x0, Math.floor(rect.width * scale)));
  const h = Math.max(1, Math.min(maxH - y0, Math.floor(rect.height * scale)));
  const imgData = ctx.getImageData(x0, y0, w, h).data;

  const cols = 4;
  const rows = 3;
  const tiles: Rgb[] = [];
  for (let row = 0; row < rows; row += 1) {
    const ty0 = Math.floor((row * h) / rows);
    const ty1 = Math.max(ty0 + 1, Math.floor(((row + 1) * h) / rows));
    for (let col = 0; col < cols; col += 1) {
      const tx0 = Math.floor((col * w) / cols);
      const tx1 = Math.max(tx0 + 1, Math.floor(((col + 1) * w) / cols));
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let y = ty0; y < ty1; y += 2) {
        for (let x = tx0; x < tx1; x += 2) {
          const idx = (y * w + x) * 4;
          r += imgData[idx]!;
          g += imgData[idx + 1]!;
          b += imgData[idx + 2]!;
          count += 1;
        }
      }
      if (count > 0) {
        tiles.push({ r: Math.round(r / count), g: Math.round(g / count), b: Math.round(b / count) });
      }
    }
  }
  return tiles.length > 0 ? tiles : [{ r: 64, g: 56, b: 50 }];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCreativeToCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  format: AdFormatSpec,
  placement: ImagePlacement,
  backdropHex: string,
  copy: AdCopy,
  showBoxes: boolean,
  productMaskVerified: boolean,
): LayoutGuardResult {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return evaluateLayoutGuard({
      format,
      productBox: placement.productBox,
      backdropHex,
      productMaskVerified,
    });
  }

  const scale = canvas.width / format.width;

  // 1. Backdrop + product photo
  ctx.fillStyle = backdropHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(
    img,
    placement.cropRect.x,
    placement.cropRect.y,
    placement.cropRect.width,
    placement.cropRect.height,
    placement.drawRect.x * scale,
    placement.drawRect.y * scale,
    placement.drawRect.width * scale,
    placement.drawRect.height * scale,
  );

  // 2. Measure local tile backgrounds behind every candidate safe zone
  const zones = buildCandidateZones(format);
  const zoneBackgrounds: Partial<Record<ZoneId, Rgb[]>> = {};
  for (const z of zones) {
    zoneBackgrounds[z.id] = measureZoneTileRgbs(ctx, z.textBox, scale, canvas.width, canvas.height);
  }

  // 3. Evaluate Layout Guard
  const guard = evaluateLayoutGuard({
    format,
    productBox: placement.productBox,
    backdropHex,
    zoneBackgrounds,
    allowScrim: true,
    productMaskVerified,
  });

  // 4. Draw scrim if needed for WCAG AA
  if (guard.scrimColor) {
    ctx.save();
    drawRoundedRect(
      ctx,
      guard.panelBox.x * scale,
      guard.panelBox.y * scale,
      guard.panelBox.width * scale,
      guard.panelBox.height * scale,
      12 * scale,
    );
    ctx.fillStyle = guard.scrimColor;
    ctx.fill();
    ctx.restore();
  }

  // 5. Typography clipped strictly inside textBox and above CTA
  const layout = computeCopyTextLayout(copy, guard.textBox, guard.ctaBox);
  const maxTextW = Math.max(1, guard.textBox.width * scale);

  ctx.save();
  ctx.beginPath();
  ctx.rect(
    layout.clipBox.x * scale,
    layout.clipBox.y * scale,
    layout.clipBox.width * scale,
    layout.clipBox.height * scale,
  );
  ctx.clip();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = guard.mutedColor;
  ctx.font = `700 ${Math.round(18 * scale)}px Archivo, Arial, sans-serif`;
  ctx.fillText(
    `${copy.badge} - ${format.id}`,
    guard.textBox.x * scale,
    layout.badgeY * scale,
    maxTextW,
  );

  ctx.fillStyle = guard.textColor;
  ctx.font = `700 ${Math.round(layout.headlineSize * scale)}px Archivo, Arial, sans-serif`;
  layout.headlineLines.forEach((line, idx) => {
    ctx.fillText(
      line,
      guard.textBox.x * scale,
      (layout.headlineStartY + idx * layout.headlineStep) * scale,
      maxTextW,
    );
  });

  ctx.fillStyle = guard.mutedColor;
  ctx.font = `400 ${Math.round(layout.bodySize * scale)}px Archivo, Arial, sans-serif`;
  layout.bodyLines.forEach((line, idx) => {
    ctx.fillText(
      line,
      guard.textBox.x * scale,
      (layout.bodyStartY + idx * layout.bodyStep) * scale,
      maxTextW,
    );
  });
  ctx.restore();

  // 6. CTA button
  drawRoundedRect(
    ctx,
    guard.ctaBox.x * scale,
    guard.ctaBox.y * scale,
    guard.ctaBox.width * scale,
    guard.ctaBox.height * scale,
    8 * scale,
  );
  ctx.fillStyle = guard.ctaBg;
  ctx.fill();

  ctx.fillStyle = guard.ctaText;
  ctx.font = `700 ${Math.round(25 * scale)}px Archivo, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    copy.cta,
    (guard.ctaBox.x + guard.ctaBox.width / 2) * scale,
    (guard.ctaBox.y + guard.ctaBox.height / 2) * scale,
  );

  // 7. Optional QA bounding boxes overlay
  if (showBoxes) {
    ctx.save();
    ctx.lineWidth = Math.max(2, 4 * scale);
    ctx.strokeStyle = '#bd8148';
    ctx.setLineDash([10 * scale, 6 * scale]);
    ctx.strokeRect(
      guard.productBox.x * scale,
      guard.productBox.y * scale,
      guard.productBox.width * scale,
      guard.productBox.height * scale,
    );
    ctx.setLineDash([]);
    ctx.strokeStyle = '#22c55e';
    ctx.strokeRect(
      guard.textBox.x * scale,
      guard.textBox.y * scale,
      guard.textBox.width * scale,
      guard.textBox.height * scale,
    );
    ctx.strokeStyle = '#38bdf8';
    ctx.strokeRect(
      guard.ctaBox.x * scale,
      guard.ctaBox.y * scale,
      guard.ctaBox.width * scale,
      guard.ctaBox.height * scale,
    );
    ctx.restore();
  }

  return guard;
}

function initAdPack(root: HTMLElement) {
  const benefitInput = root.querySelector<HTMLInputElement>('[data-adpack-benefit]');
  const fileInput = root.querySelector<HTMLInputElement>('[data-adpack-file]');
  const clearBtn = root.querySelector<HTMLButtonElement>('[data-adpack-clear]');
  const boxesInput = root.querySelector<HTMLInputElement>('[data-adpack-boxes]');
  const costRowsEl = root.querySelector<HTMLElement>('[data-cost-rows]');
  const costNoteEl = root.querySelector<HTMLElement>('[data-cost-note]');
  const costTotalCreditsEl = root.querySelector<HTMLElement>('[data-cost-total-credits]');
  const costTotalUsdEl = root.querySelector<HTMLElement>('[data-cost-total-usd]');
  const costPerUnitEl = root.querySelector<HTMLElement>('[data-cost-per-unit]');

  const imageCache = new Map<string, HTMLImageElement>();
  let customObjectUrl: string | null = null;
  let customImage: HTMLImageElement | null = null;
  let userEditedBenefit = false;

  const selectedValue = (name: string, fallback: string) =>
    root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? fallback;

  const selectedImageUrl = () =>
    root.querySelector<HTMLInputElement>('input[name="adpack-product"]:checked')?.dataset.img ?? '';

  function loadImage(url: string): Promise<HTMLImageElement> {
    const cached = imageCache.get(url);
    if (cached && cached.complete && cached.naturalWidth > 0) return Promise.resolve(cached);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        imageCache.set(url, img);
        resolve(img);
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  function updateCopyCards(copyByAngle: Record<AdAngleId, AdCopy>) {
    for (const angleId of AD_ANGLES) {
      const card = root.querySelector<HTMLElement>(`[data-angle-card="${angleId}"]`);
      if (!card) continue;
      const c = copyByAngle[angleId];
      const set = (sel: string, val: string) => {
        const el = card.querySelector(sel);
        if (el) el.textContent = val;
      };
      set('[data-angle-label]', c.angleLabel);
      set('[data-angle-headline]', c.headline);
      set('[data-angle-body]', c.body);
      set('[data-angle-cta]', c.cta);
    }
  }

  function updateCostTable(productId: string, lang: AdLang, mode: CostMode) {
    const preset = getPreset(productId);
    const cost = calculatePackCost({
      productId: preset.id,
      productName: lang === 'pl' ? preset.namePl : preset.name,
      basePhotoCredits: preset.baseCredits,
      basePhotoSeconds: preset.baseSeconds,
      mode,
    });
    if (costNoteEl) costNoteEl.textContent = cost.note;
    if (costTotalCreditsEl) costTotalCreditsEl.textContent = cost.totalCredits.toFixed(2);
    if (costTotalUsdEl) costTotalUsdEl.textContent = `$${cost.totalUsd.toFixed(2)}`;
    if (costPerUnitEl) {
      costPerUnitEl.textContent = `Per creative: ${cost.creditsPerCreative.toFixed(2)} credits ($${cost.usdPerCreative.toFixed(3)} at $${cost.usdPerCredit.toFixed(2)}/credit reference rate).`;
    }
    if (costRowsEl) {
      costRowsEl.replaceChildren(
        ...cost.items.map((item) => {
          const tr = document.createElement('tr');
          const th = document.createElement('th');
          th.scope = 'row';
          th.append(document.createTextNode(item.label));
          const small = document.createElement('small');
          small.textContent = item.detail;
          th.append(small);

          const tdCr = document.createElement('td');
          tdCr.textContent = item.credits.toFixed(2);
          const tdUsd = document.createElement('td');
          tdUsd.textContent = `$${item.usd.toFixed(2)}`;
          tr.append(th, tdCr, tdUsd);
          return tr;
        }),
      );
    }
  }

  async function renderAll() {
    const productId = selectedValue('adpack-product', 'coffee');
    const angle = selectedValue('adpack-angle', 'outcome') as AdAngleId;
    const lang = selectedValue('adpack-lang', 'en') as AdLang;
    const costMode = selectedValue('adpack-cost-mode', 'offline-reuse') as CostMode;
    const showBoxes = Boolean(boxesInput?.checked);
    const preset = getPreset(productId);

    if (benefitInput && !userEditedBenefit) {
      benefitInput.value = lang === 'pl' ? preset.defaultBenefitPl : preset.defaultBenefitEn;
    }

    const benefit = benefitInput?.value ?? '';
    const copyByAngle = buildAllCopyVariants(preset, lang, benefit);
    const activeCopy = copyByAngle[angle];

    updateCopyCards(copyByAngle);
    updateCostTable(productId, lang, costMode);

    let img: HTMLImageElement;
    try {
      img = customImage ?? (await loadImage(selectedImageUrl()));
    } catch {
      return;
    }

    const srcW = img.naturalWidth || preset.sourceWidth;
    const srcH = img.naturalHeight || preset.sourceHeight;
    const normBox = customImage
      ? { x: 0.25, y: 0.15, width: 0.5, height: 0.7 }
      : preset.productBox;

    for (const format of AD_FORMATS) {
      const card = root.querySelector<HTMLElement>(`[data-adpack-format="${format.id}"]`);
      const canvas = card?.querySelector<HTMLCanvasElement>(`[data-adpack-canvas="${format.id}"]`);
      if (!card || !canvas) continue;

      const placement = computeImagePlacement(srcW, srcH, format.width, format.height, normBox);
      const guard = drawCreativeToCanvas(
        canvas,
        img,
        format,
        placement,
        preset.backdropHex,
        activeCopy,
        showBoxes,
        !customImage,
      );

      const badge = card.querySelector<HTMLElement>('[data-guard-badge]');
      if (badge) {
        badge.textContent = guard.status.toUpperCase();
        badge.className = `adpack-badge status-${guard.status}`;
      }
      const zoneEl = card.querySelector('[data-guard-zone]');
      if (zoneEl) zoneEl.textContent = guard.selectedZone;
      const overlapEl = card.querySelector('[data-guard-overlap]');
      if (overlapEl) {
        overlapEl.textContent = guard.productMaskVerified
          ? `${Math.round(guard.maxOverlapRatio * 100)}%`
          : 'Unverified';
      }
      const contrastEl = card.querySelector('[data-guard-contrast]');
      if (contrastEl) contrastEl.textContent = `${guard.effectiveContrastRatio.toFixed(1)}:1`;
      const summaryEl = card.querySelector('[data-guard-summary]');
      if (summaryEl) summaryEl.textContent = guard.summary;
    }
  }

  async function downloadFormat(formatId: AdFormatId) {
    const productId = selectedValue('adpack-product', 'coffee');
    const angle = selectedValue('adpack-angle', 'outcome') as AdAngleId;
    const lang = selectedValue('adpack-lang', 'en') as AdLang;
    const showBoxes = Boolean(boxesInput?.checked);
    const preset = getPreset(productId);
    const format = AD_FORMATS.find((f) => f.id === formatId);
    if (!format) return;

    const img = customImage ?? (await loadImage(selectedImageUrl()));
    const srcW = img.naturalWidth || preset.sourceWidth;
    const srcH = img.naturalHeight || preset.sourceHeight;
    const normBox = customImage
      ? { x: 0.25, y: 0.15, width: 0.5, height: 0.7 }
      : preset.productBox;
    const placement = computeImagePlacement(srcW, srcH, format.width, format.height, normBox);
    const copy = buildAllCopyVariants(preset, lang, benefitInput?.value ?? '')[angle];

    const offscreen = document.createElement('canvas');
    offscreen.width = format.width;
    offscreen.height = format.height;
    drawCreativeToCanvas(
      offscreen,
      img,
      format,
      placement,
      preset.backdropHex,
      copy,
      showBoxes,
      !customImage,
    );

    const link = document.createElement('a');
    link.download = `${preset.id}-${angle}-${format.id.replace(':', 'x')}.png`;
    link.href = offscreen.toDataURL('image/png');
    link.click();
  }

  root.addEventListener('change', (ev) => {
    const target = ev.target as HTMLInputElement | null;
    if (!target) return;
    if (target.name === 'adpack-product' || target.name === 'adpack-lang') {
      userEditedBenefit = false;
    }
    void renderAll();
  });

  benefitInput?.addEventListener('input', () => {
    userEditedBenefit = true;
    void renderAll();
  });

  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (customObjectUrl) URL.revokeObjectURL(customObjectUrl);
    customObjectUrl = URL.createObjectURL(file);
    void loadImage(customObjectUrl).then((img) => {
      customImage = img;
      if (clearBtn) clearBtn.hidden = false;
      void renderAll();
    });
  });

  clearBtn?.addEventListener('click', () => {
    if (customObjectUrl) {
      URL.revokeObjectURL(customObjectUrl);
      customObjectUrl = null;
    }
    customImage = null;
    if (fileInput) fileInput.value = '';
    clearBtn.hidden = true;
    void renderAll();
  });

  for (const btn of root.querySelectorAll<HTMLButtonElement>('[data-adpack-download]')) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.adpackDownload as AdFormatId | undefined;
      if (id) void downloadFormat(id);
    });
  }

  void renderAll();
}

const section = document.querySelector<HTMLElement>('[data-adpack]');
if (section) initAdPack(section);
