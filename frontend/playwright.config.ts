import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  use: {
    actionTimeout: 6500,
    navigationTimeout: 15000,
    baseURL: 'http://127.0.0.1:18080',
    browserName: 'chromium',
    channel: 'chrome',
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 900 },
    trace: 'off',
  },
  retries: 0,
  timeout: 45000,
})
