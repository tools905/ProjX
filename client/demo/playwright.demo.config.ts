import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.', testMatch: 'demo.spec.ts', timeout: 300_000, workers: 1,
  expect: { timeout: 20_000 },
  use: { baseURL: 'http://localhost:3000', launchOptions: { slowMo: 120 } },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
