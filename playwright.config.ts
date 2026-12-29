import { defineConfig } from '@playwright/test';

const out = process.env.WYNIKI ?? 'wyniki';
const server = (port: number, data: string) => ({
  command: `npx astro preview --ignore-lock --host 127.0.0.1 --port ${port}`,
  env: { PSL_DATA: data },
  url: `http://127.0.0.1:${port}/`,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: `${out}/szczegoly`,
  reporter: [['list'], ['json', { outputFile: `${out}/wynik.json` }]],
  timeout: 45_000,
  workers: 2,
  use: { baseURL: 'http://127.0.0.1:4321', browserName: 'chromium', trace: 'retain-on-failure' },
  projects: [
    { name: '1440', use: { viewport: { width: 1440, height: 900 } } },
    { name: '390', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  ],
  // 4321 is the real page, 4322 the same page with test data.
  webServer: [server(4321, ''), server(4322, 'probne')],
});
