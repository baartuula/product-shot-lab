// Deterministic offline generator: 1 product photo -> 3 ad formats (1:1, 4:5, 9:16)
// using Sharp + SVG overlays and pixel-measured WCAG AA layout guard.
// Runs at 0 cloud credits and makes no network calls.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import {
  AD_FORMATS,
  buildAllCopyVariants,
  buildCandidateZones,
  calculatePackCost,
  computeImagePlacement,
  evaluateLayoutGuard,
  getPreset,
  hexToRgb,
  renderAdOverlaySvg,
} from '../src/lib/ad-pack/index.ts';

function parseArgs(argv) {
  const args = {
    product: 'coffee',
    angle: 'outcome',
    lang: 'en',
    benefit: '',
    out: 'docs/ad-pack-evidence',
    boxes: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--product' && argv[i + 1]) args.product = argv[++i];
    else if (token === '--angle' && argv[i + 1]) args.angle = argv[++i];
    else if (token === '--lang' && argv[i + 1]) args.lang = argv[++i];
    else if (token === '--benefit' && argv[i + 1]) args.benefit = argv[++i];
    else if (token === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (token === '--boxes') args.boxes = true;
  }
  return args;
}

function measureZoneTileRgbs(rawBuffer, imgW, imgH, channels, rect) {
  const x0 = Math.max(0, Math.min(imgW - 1, Math.floor(rect.x)));
  const y0 = Math.max(0, Math.min(imgH - 1, Math.floor(rect.y)));
  const x1 = Math.max(x0 + 1, Math.min(imgW, Math.floor(rect.x + rect.width)));
  const y1 = Math.max(y0 + 1, Math.min(imgH, Math.floor(rect.y + rect.height)));
  const w = x1 - x0;
  const h = y1 - y0;

  const cols = 4;
  const rows = 3;
  const tiles = [];
  const step = 4;
  for (let row = 0; row < rows; row += 1) {
    const ty0 = y0 + Math.floor((row * h) / rows);
    const ty1 = Math.max(ty0 + 1, y0 + Math.floor(((row + 1) * h) / rows));
    for (let col = 0; col < cols; col += 1) {
      const tx0 = x0 + Math.floor((col * w) / cols);
      const tx1 = Math.max(tx0 + 1, x0 + Math.floor(((col + 1) * w) / cols));
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;
      for (let y = ty0; y < ty1; y += step) {
        for (let x = tx0; x < tx1; x += step) {
          const idx = (y * imgW + x) * channels;
          rSum += rawBuffer[idx];
          gSum += rawBuffer[idx + 1];
          bSum += rawBuffer[idx + 2];
          count += 1;
        }
      }
      if (count > 0) {
        tiles.push({
          r: Math.round(rSum / count),
          g: Math.round(gSum / count),
          b: Math.round(bSum / count),
        });
      }
    }
  }
  return tiles.length > 0 ? tiles : [{ r: 64, g: 56, b: 50 }];
}

async function renderBaseCanvas(sourcePath, format, placement, backdropHex) {
  const bg = hexToRgb(backdropHex);
  const cropped = await sharp(sourcePath)
    .extract({
      left: placement.cropRect.x,
      top: placement.cropRect.y,
      width: placement.cropRect.width,
      height: placement.cropRect.height,
    })
    .resize(placement.drawRect.width, placement.drawRect.height, { fit: 'fill' })
    .toBuffer();

  return sharp({
    create: {
      width: format.width,
      height: format.height,
      channels: 3,
      background: { r: bg.r, g: bg.g, b: bg.b },
    },
  })
    .composite([{ input: cropped, left: placement.drawRect.x, top: placement.drawRect.y }])
    .raw()
    .toBuffer({ resolveWithObject: true });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const preset = getPreset(args.product);
  const lang = args.lang === 'pl' ? 'pl' : 'en';
  const angle = ['pain', 'outcome', 'proof'].includes(args.angle) ? args.angle : 'outcome';
  const copyByAngle = buildAllCopyVariants(preset, lang, args.benefit);
  const copy = copyByAngle[angle];
  const outDir = resolve(args.out);
  mkdirSync(outDir, { recursive: true });

  const sourcePath = resolve(preset.assetFile);
  const meta = await sharp(sourcePath).metadata();
  const srcW = meta.width ?? preset.sourceWidth;
  const srcH = meta.height ?? preset.sourceHeight;

  const summary = [];

  for (const format of AD_FORMATS) {
    const placement = computeImagePlacement(srcW, srcH, format.width, format.height, preset.productBox);
    const { data: rawData, info } = await renderBaseCanvas(sourcePath, format, placement, preset.backdropHex);

    const zones = buildCandidateZones(format);
    const zoneBackgrounds = {};
    for (const z of zones) {
      zoneBackgrounds[z.id] = measureZoneTileRgbs(rawData, info.width, info.height, info.channels, z.textBox);
    }

    const guard = evaluateLayoutGuard({
      format,
      productBox: placement.productBox,
      backdropHex: preset.backdropHex,
      zoneBackgrounds,
      allowScrim: true,
    });

    const overlaySvg = renderAdOverlaySvg({ format, copy, guard, showBoxes: args.boxes });
    const slug = format.id.replace(':', 'x');
    const outFile = resolve(outDir, `${preset.id}-${angle}-${slug}.png`);

    await sharp(rawData, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .composite([{ input: Buffer.from(overlaySvg), top: 0, left: 0 }])
      .png({ compressionLevel: 9 })
      .toFile(outFile);

    summary.push({
      format: format.id,
      file: `${preset.id}-${angle}-${slug}.png`,
      size: `${format.width}x${format.height}`,
      zone: guard.selectedZone,
      status: guard.status,
      overlapPct: Math.round(guard.maxOverlapRatio * 100),
      contrast: `${guard.effectiveContrastRatio.toFixed(2)}:1`,
      wcagAaPass: guard.wcagAaPass,
      scrimApplied: guard.scrimApplied,
    });
  }

  const cost = calculatePackCost({
    productId: preset.id,
    productName: preset.name,
    basePhotoCredits: preset.baseCredits,
    basePhotoSeconds: preset.baseSeconds,
    mode: 'offline-reuse',
    formatsCount: summary.length,
    anglesCount: 1,
  });

  const manifestPath = resolve(outDir, `${preset.id}-${angle}-manifest.json`);
  writeFileSync(
    manifestPath,
    `${JSON.stringify({ product: preset.id, angle, lang, cost, outputs: summary }, null, 2)}\n`,
    'utf8',
  );

  for (const row of summary) {
    console.log(
      `${row.format} (${row.size}) -> ${row.file} | zone=${row.zone} status=${row.status} overlap=${row.overlapPct}% contrast=${row.contrast}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
