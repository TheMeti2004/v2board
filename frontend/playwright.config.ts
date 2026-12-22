import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  projects: process.env.P12_BROWSERS === '1' ? [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ] : undefined,
  use: {
    actionTimeout: 6500,
    navigationTimeout: 15000,
    baseURL: 'http://127.0.0.1:18080',
    browserName: 'chromium',
    channel: process.env.P12_BROWSERS === '1' ? undefined : 'chrome',
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
    trace: 'off',
  },
  retries: 0,
  timeout: 45000,
})
