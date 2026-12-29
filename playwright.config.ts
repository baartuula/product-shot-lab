import { defineConfig } from '@playwright/test';
import { PORTS, url } from './tests/ports';

const out = process.env.WYNIKI ?? 'wyniki';
const server = (port: number, data: string) => ({
  command: `npx astro preview --ignore-lock --host 127.0.0.1 --port ${port}`,
  env: { PSL_DATA: data, STRICT_PORT: '1' },
  url: url(port),
  // Never test a page that somebody else is running.
  reuseExistingServer: false,
});

const wide = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
// The films also run in WebKit, the engine of Safari. It is not Safari itself.
const films = { testMatch: 'films.spec.ts' };

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: `${out}/szczegoly`,
  reporter: [['list'], ['json', { outputFile: `${out}/wynik.json` }]],
  timeout: 45_000,
  workers: 2,
  use: { baseURL: url(PORTS.page), browserName: 'chromium', trace: 'retain-on-failure' },
  projects: [
    { name: '1440', use: wide },
    { name: '390', use: phone },
    { name: 'webkit-1440', ...films, use: { ...wide, browserName: 'webkit' } },
    { name: 'webkit-390', ...films, use: { ...phone, browserName: 'webkit' } },
  ],
  webServer: [server(PORTS.page, ''), server(PORTS.testData, 'probne')],
});
