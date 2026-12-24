import { defineConfig } from '@playwright/test';

const PORT = 3100;
/** For a computer without a graphics card, such as most build servers. */
const SOFTWARE = process.env.E2E_SOFTWARE === '1';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: SOFTWARE ? 3 : 6,
  timeout: 150_000,
  use: {
    // Uses the installed Google Chrome, so there is no browser to download.
    channel: 'chrome',
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 480, height: 640 },
    // Chrome would otherwise draw the 3D board on the processor, which takes far longer.
    launchOptions: { args: SOFTWARE ? [] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'] },
  },
  webServer: {
    command: 'pnpm build && pnpm start',
    url: `http://localhost:${PORT}`,
    // Online tests run with reduced motion, so there is no animation to wait for.
    env: {
      PORT: String(PORT),
      NEXT_DIST_DIR: '.next-e2e',
      PACE: '0',
      DATA_FILE: ':memory:',
      QUICK_START_MS: '2000',
      // Every test comes from one address, so together they would reach the usual limit.
      ENTRIES_PER_MINUTE: '500',
    },
    timeout: 120_000,
  },
});
