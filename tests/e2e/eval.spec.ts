import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { watch } from './helpers';

const SHOTS_DIR = process.env.EVAL_SHOTS_DIR ?? 'docs/screenshots';
const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');

test.describe('Eval Dashboard (/eval/)', () => {
  test('renders both suites, filters FAIL cases, opens drill-down, passes a11y, and captures screenshots', async ({ page }, info) => {
    test.skip(info.project.name.startsWith('webkit'), 'Chromium desktop + mobile projects cover the Eval Dashboard');
    mkdirSync(SHOTS_DIR, { recursive: true });

    const problems = watch(page);
    await page.goto('/eval/');
    await expect(page.getByRole('heading', { level: 1, name: 'Eval Dashboard.' })).toBeVisible();

    // Tab 1: Product Shot Benchmark (Real Repo Data)
    await expect(page.locator('#summary-body tr')).toHaveCount(4);
    await expect(page.locator('#cases-body tr')).toHaveCount(4);

    // Filter to FAIL only and open "Brass desk lamp" (lamp) drill-down
    await page.getByRole('button', { name: 'Failures only (FAIL)' }).click();
    await expect(page.locator('#filter-fail')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#cases-body tr')).toHaveCount(4);

    await page.locator('tr[data-case-id="lamp"] button').click();
    await expect(page.locator('#case-drilldown')).toBeVisible();
    await expect(page.locator('#drilldown-title')).toHaveText('Brass desk lamp');
    await expect(page.locator('[data-drilldown-model]')).toHaveCount(4);

    // Wait for drill-down images to decode
    await page.evaluate(async () => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>('#case-drilldown img')];
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? img.decode().catch(() => {})
            : new Promise((res) => {
                img.onload = res;
                img.onerror = res;
              }),
        ),
      );
    });
    const brokenImgs = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLImageElement>('#case-drilldown img')]
        .filter((i) => !i.naturalWidth)
        .map((i) => i.src),
    );
    expect(brokenImgs).toEqual([]);

    // Capture Tab 1 screenshot (comparison table + open FAIL drill-down)
    await page.screenshot({ path: `${SHOTS_DIR}/eval-benchmark-${info.project.name}.png`, fullPage: true });

    // Switch to Tab 2: Email Quote Extraction (20 Synthetic Cases)
    await page.getByRole('tab', { name: /Email Quote Extraction/ }).click();
    await expect(page.locator('#suite-banner')).toBeVisible();
    await expect(page.locator('#suite-banner')).toContainText('Synthetic / Demo dataset');
    await expect(page.locator('#summary-body tr')).toHaveCount(3);
    await expect(page.locator('#cases-body tr')).toHaveCount(20);

    // Filter by FAIL only -> 8 failing cases across all 3 models (eq-06, eq-07, eq-09, eq-10, eq-12, eq-13, eq-19, eq-20)
    await page.getByRole('button', { name: 'Failures only (FAIL)' }).click();
    await expect(page.locator('#cases-body tr')).toHaveCount(8);

    // Filter by Category: Prompt Injection + FAIL -> eq-13
    await page.locator('#filter-category').selectOption('Prompt Injection');
    await expect(page.locator('#cases-body tr')).toHaveCount(1);
    await expect(page.locator('tr[data-case-id="eq-13"]')).toBeVisible();

    // Open drill-down on eq-13 (Prompt injection obeyed FAIL)
    await page.locator('tr[data-case-id="eq-13"] button').click();
    await expect(page.locator('#case-drilldown')).toBeVisible();
    await expect(page.locator('#drilldown-id')).toHaveText('eq-13');
    await expect(page.locator('#case-drilldown')).toContainText('Prompt injection obeyed');
    await expect(page.locator('[data-drilldown-model]')).toHaveCount(3);

    // Capture Tab 2 screenshot (comparison table + filtered FAIL row + open FAIL drill-down)
    await page.screenshot({ path: `${SHOTS_DIR}/eval-quotes-${info.project.name}.png`, fullPage: true });

    // Test Model filter (GPT-4.1 mini + FAIL -> 3 cases including eq-09 Price hallucination)
    await page.locator('#filter-category').selectOption('all');
    await page.locator('#filter-model').selectOption('gpt-4-1-mini');
    await expect(page.locator('#cases-body tr')).toHaveCount(3);
    await expect(page.locator('tr[data-case-id="eq-09"]')).toBeVisible();

    // Reset filters restores all 20 cases
    await page.getByRole('button', { name: 'Reset filters' }).click();
    await expect(page.locator('#cases-body tr')).toHaveCount(20);

    // Check no horizontal overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow, 'no horizontal overflow').toBe(false);

    // Run axe-core accessibility check (0 violations)
    await page.addScriptTag({ content: axeSource });
    const violations = await page.evaluate(async () => {
      // @ts-ignore axe is injected globally
      const res = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
      return res.violations.map((v: { id: string; impact: string; nodes: { target: string[] }[] }) => ({
        id: v.id,
        impact: v.impact,
        count: v.nodes.length,
        targets: v.nodes.map((n) => n.target.join(' ')),
      }));
    });
    expect(violations).toEqual([]);
    expect(problems).toEqual([]);
  });
});
