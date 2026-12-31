# Ad Pack Module Report (1 Product -> Meta/IG Ad Pack)

## Scope Delivered
- **Core offline module (`src/lib/ad-pack/`)**:
  - `types.ts`, `presets.ts`, `copy.ts`, `layout-guard.ts`, `cost.ts`, `svg.ts`, `index.ts`.
  - Uses 3 existing repo product photos (`coffee-ad.jpg`, `oil-ad.jpg`, `lamp-ad.jpg`) plus optional local image upload in the browser, at 0 new Comfy Cloud / paid API credits.
  - Deterministic 3-format layout (`1:1` 1080x1080, `4:5` 1080x1350, `9:16` 1080x1920) and 3 copy angles (`Pain`, `Outcome`, `Proof`) in EN with a PL toggle and editable short benefit line.
  - **Automated layout guard (`evaluateLayoutGuard`)**: checks exact bounding-box overlap between text/CTA zones and the product bounding box, verifies WCAG AA contrast (`>= 4.5:1`) against measured pixel backgrounds, automatically applies a high-contrast scrim or relocates text to a clear safe zone, and emits explicit warnings when no collision-free zone exists.
  - **Explicit pack cost breakdown (`calculatePackCost`)**: compares `offline-reuse` (`0.00` credits / `$0.00`), `local-mac` (`0.00` credits / `$0.00`), and `cloud-base` (measured repo base shot credits from `src/data/work.ts`: `8.31` coffee, `8.43` oil, `8.81` lamp; `0.00` credits for format renders, copy variants, and layout guard QA).
- **Web preview section (`src/components/AdPack.astro`, `src/scripts/ad-pack.ts`)**:
  - Integrated into `src/pages/index.astro` (`#ad-pack`) and top navigation (`src/components/Hero.astro`), styled in `src/styles/site.css` to match Product Shot Lab typography and palette.
  - Live HTML5 Canvas rendering for all 3 formats with optional QA bounding-box overlay and full-resolution PNG download (`1080x1080`, `1080x1350`, `1080x1920`).
- **Offline CLI PNG generator (`scripts/generate-ad-pack.mjs`)**:
  - Uses `sharp` + SVG overlays to render deterministic full-resolution PNGs and JSON manifests offline.

## Offline Evidence Outputs (`docs/ad-pack-evidence/`)
Generated at 0 cloud credits using `node scripts/generate-ad-pack.mjs` (each manifest records `formatsCount: 3`, `anglesCount: 1`, `creativeCount: 3` matching its 3 PNG files):
- **Ground coffee (`outcome`, EN)**:
  - `coffee-outcome-1x1.png` (1080x1080): `top-left`, `OK`, `0%` overlap, `12.29:1` worst-tile contrast (scrim applied)
  - `coffee-outcome-4x5.png` (1080x1350): `top-bar`, `OK`, `0%` overlap, `7.07:1` worst-tile contrast
  - `coffee-outcome-9x16.png` (1080x1920): `top-bar`, `OK`, `0%` overlap, `7.07:1` worst-tile contrast
- **Eucalyptus oil (`pain`, EN)**:
  - `oil-pain-1x1.png` (1080x1080): `top-left`, `OK`, `0%` overlap, `12.97:1` worst-tile contrast (scrim applied)
  - `oil-pain-4x5.png` (1080x1350): `top-left`, `RELOCATED` (moved from `top-bar`), `0%` overlap, `12.01:1` worst-tile contrast (scrim applied)
  - `oil-pain-9x16.png` (1080x1920): `top-left`, `WARNING`, `35%` overlap (tall bottle fills Stories safe zone), `12.12:1` worst-tile contrast (scrim applied)
- **Brass desk lamp (`proof`, EN)**:
  - `lamp-proof-1x1.png` (1080x1080): `top-left`, `WARNING`, `33%` overlap (centered lamp in full-bleed square), `7.45:1` worst-tile contrast
  - `lamp-proof-4x5.png` (1080x1350): `top-bar`, `OK`, `0%` overlap, `10.29:1` worst-tile contrast
  - `lamp-proof-9x16.png` (1080x1920): `top-bar`, `OK`, `0%` overlap, `10.29:1` worst-tile contrast

## Verification Status
- `node --test tests/ad-pack.test.mjs tests/contrast.test.mjs`: all 19 tests passed (15 ad-pack unit/regression tests + 4 contrast tests), covering `mutedColor` AA gating, local bright-tile scrim activation, long unspaced token wrapping + CTA clearance, `unverified` custom upload status, exact `1%` overlap boundary, and `src/data/work.ts` cost parity.
- `npx astro check`: passed (`Result (65 files): 0 errors, 0 warnings, 0 hints`).
- **Pending on MacBook**: full `npm run check` (`astro build` + `build:probne` + `tests/static.test.mjs`) and `npm run test:e2e` (including `tests/e2e/ad-pack.spec.ts` desktop/mobile screenshots) were skipped on the 2-core GCP host per coordinator instruction.

## Known Limits / Weak Spots
- Centered tall products in same-aspect full-bleed crops (`oil` in `9:16`, `lamp` in `1:1`) still trigger a `WARNING` overlap flag instead of rescaling/reframing the source image into a smaller inset.
- Custom user-uploaded photos have no client-side foreground segmentation, so the layout guard marks them `UNVERIFIED` ("Custom upload - verify product clearance manually") rather than reporting green `OK`.
- `dist/` static checks and Playwright desktop/mobile E2E screenshots have not yet been executed on this machine and need a MacBook verification run before merge.
