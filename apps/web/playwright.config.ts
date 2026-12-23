import { defineConfig } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 150_000,
  // Uses the installed Google Chrome, so there is no browser to download.
  use: { channel: 'chrome', baseURL: `http://localhost:${PORT}`, viewport: { width: 480, height: 640 } },
  webServer: {
    command: `pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
  },
});
