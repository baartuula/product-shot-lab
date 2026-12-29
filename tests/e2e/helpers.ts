import { expect, type Page } from '@playwright/test';
import { PORTS, url } from '../ports';

export const TEST_DATA = url(PORTS.testData);
export const OUT = process.env.WYNIKI ?? 'wyniki';

/** Collects console errors and failed requests from now on. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  // The browser cancels media requests when it has enough data, and when a film goes back to its poster.
  page.on('requestfailed', (r) => !/ERR_ABORTED|cancel/i.test(r.failure()?.errorText ?? '') && problems.push(`failed: ${r.url()}`));
  return problems;
}

export async function introDone(page: Page) {
  await page.waitForFunction(() => !document.documentElement.classList.contains('intro'));
  await expect(page.locator('.handle')).toHaveCSS('opacity', '1');
}

/** Where the slanted edge is, in the units of the 1440 x 900 frame. */
export const edge = (page: Page) =>
  page.locator('.hero-in').evaluate((el) => {
    const style = getComputedStyle(el);
    return { h: Number(style.getPropertyValue('--h')), k: Number(style.getPropertyValue('--k')) };
  });

/** Scrolls through the page, so that every lazy photo loads. Hidden ones, in dialogs and in the benchmark, do not load. */
export async function loadAll(page: Page) {
  await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      scrollTo({ top: y, behavior: 'instant' });
      await wait(60);
    }
    await Promise.all([...document.images].filter((img) => img.checkVisibility()).map((img) => img.decode().catch(() => {})));
    scrollTo({ top: 0, behavior: 'instant' });
    await wait(200);
  });
}

/** One finger on the element that matches `selector`. After every step the page draws a frame, as with a real finger. */
export async function finger(page: Page, selector: string) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return async (from: [number, number], to: [number, number], steps: number) => {
    const hit = await page.evaluate(([x, y, s]) => !!document.elementFromPoint(x, y)?.closest(s), [...from, selector] as const);
    expect(hit, `the finger starts on ${selector}`).toBe(true);
    await send('touchStart', ...from);
    for (let i = 1; i <= steps; i += 1) {
      await send('touchMove', from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    await send('touchEnd');
  };
}
