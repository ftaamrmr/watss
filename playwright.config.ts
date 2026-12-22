import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const chromium = process.env.CHROMIUM_PATH || '/usr/bin/chromium';

export default defineConfig({
  testDir: './e2e',
  outputDir: './coverage/playwright',
  workers: 1,
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'node e2e/serve.mjs',
        env: { HOSTNAME: '127.0.0.1', PORT: '3000' },
        url: 'http://127.0.0.1:3000/api/health',
        reuseExistingServer: false,
        timeout: 90_000,
      },
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.BASE_URL || 'http://127.0.0.1:3000',
    browserName: 'chromium',
    launchOptions: existsSync(chromium) ? { executablePath: chromium } : {},
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'mobile',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
