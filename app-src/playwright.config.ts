// End-to-end tests in demo mode (no backend). Runs on the installed Google Chrome: npm run e2e
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e', timeout: 45_000, fullyParallel: true, retries: 0, reporter: [['list']],
  use: { baseURL: 'http://localhost:5175/', channel: 'chrome', trace: 'retain-on-failure' },
  webServer: { command: 'npx vite --port 5175 --strictPort', url: 'http://localhost:5175/', reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
});
