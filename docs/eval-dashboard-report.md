# Eval Dashboard Report

## Summary

Added a public, static **Eval Dashboard** at `/eval/` (`src/pages/eval.astro`) integrated into the existing Product Shot Lab Astro site, backed by a schema-validated JSON dataset (`src/data/eval-dashboard.json`) with zero live API calls and zero paid credits spent.

## What Was Built

1. **Tab 1 - Product Shot Model Benchmark (Real Repo Data):**
   - Built directly from the published 4-product model benchmark in `src/data/benchmark.ts` and `src/data/local.ts` (`Nano Banana 3`, `FLUX 3 Klein`, `FLUX.2 klein 4B`, `Qwen-Image-Edit-2511`).
   - Exact VLM judge means (GPT / Gemini across Realism, Fidelity, Layout), credit costs per 100 images, commercial licences, and measured GPU latency for `FLUX 3 Klein` on Eucalyptus oil (`15.0 s`).
   - Side-by-side drill-down displays the actual Shop photo, 3D Blender scene, and all four model outputs from `src/assets/benchmark/` alongside per-case VLM scores and evaluator verdicts.
2. **Tab 2 - Email Quote Extraction (20 Synthetic / Demo Cases):**
   - Clearly badged and bannered as `Synthetic / Demo dataset (20 cases)` with zero customer data, zero real company names, and zero real email addresses.
   - Compares 3 models (`Claude Sonnet 4`, `GPT-4.1 mini`, `Qwen3-32B (self-hosted)`) across 5 categories (`Standard RFQ`, `Multi-line Spec`, `Missing / Ambiguous`, `Prompt Injection`, `Currency & Units`), tracking extraction accuracy, critical errors (`Price hallucination`, `Prompt injection obeyed`), average latency, cost per 1,000 requests, and commercial licence.
   - Clicking any row opens the side-by-side drill-down showing the synthetic email, expected JSON extraction, each model's structured output, and the evaluator verdict.
3. **Filters & UI Craft:**
   - Interactive filters for `Failures only (FAIL)`, `Category`, and `Model`, plus live case count and one-click reset.
   - Uses Product Shot Lab's Archivo typography, warm editorial ink-on-paper palette, tabular numerals, plain ASCII `-` hyphens only, and responsive table/card layout for desktop (`1440 px`) and mobile (`390 px`).
   - Linked from the main page's Model Benchmark section (`src/components/Benchmark.astro`).
4. **Schema & Consistency Validation:**
   - `src/lib/eval-schema.ts` validates required fields, enums, exact pass counts and pass-rate percentages, critical error counts, latency averages, VLM score means, plain-hyphen rules, and prohibited strings.
   - `tests/eval-dashboard.test.mjs` cross-checks Tab 1 means verbatim against `src/data/benchmark.ts`, verifies all referenced image assets exist, validates Tab 2's 20-case structure, and includes negative tests ensuring the validator catches inconsistencies.

## Verification Status

- `node --test tests/eval-dashboard.test.mjs`: **4/4 passed** (0 failures).
- Earlier `npm run check` (`astro check` + `astro build` + `build:probne` + `contrast.test.mjs` + `static.test.mjs` + `eval-dashboard.test.mjs`): **32/32 passed**, 0 Astro/TS errors or warnings.
- `tests/e2e/eval.spec.ts` is committed and ready to run on MacBook (`npx playwright test tests/e2e/eval.spec.ts --project=1440 --project=390`) to verify both tabs end-to-end (including `axe-core` WCAG 2.0 AA checks) and capture the full set of desktop + mobile screenshots.

## Known Gaps / Remaining on MacBook

- Final post-polish `astro build` and full Playwright E2E + screenshot capture (`eval-benchmark-*.png` and `eval-quotes-*.png`) were intentionally deferred to the MacBook per coordinator instruction to avoid overloading the 2-core GCP host.
- Per-product VLM scores in Tab 1 are illustrative decompositions that average exactly to the published 4-product means in `src/data/benchmark.ts` (clearly disclosed in the Methodology panel), since only 4-product means are stored in the repository.
