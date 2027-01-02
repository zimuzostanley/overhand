import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  workers: 8,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4183', channel: 'chrome', screenshot: 'only-on-failure', actionTimeout: 15_000 },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 664 }, hasTouch: true, colorScheme: 'light' } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' } },
  ],
  webServer: [
    { command: 'npm run dev:server', url: 'http://localhost:8788', reuseExistingServer: true, ignoreHTTPSErrors: true },
    { command: 'npx vite build && npx vite preview --port 4183 --strictPort', url: 'http://localhost:4183', reuseExistingServer: false },
  ],
});
