import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
/** For a computer without a graphics card, such as most build servers. */
const SOFTWARE = process.env.E2E_SOFTWARE === '1';
const CI = !!process.env.CI;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Software rendering is slow and hungry; fewer workers keep it steady.
  workers: SOFTWARE ? 2 : 6,
  timeout: 150_000,
  retries: CI ? 2 : 0,
  forbidOnly: CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 480, height: 640 },
    // Keep evidence only when a test fails, so passing runs stay small.
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 480, height: 640 },
        // Locally, use the installed Google Chrome, so there is no browser to
        // download. In CI there is none installed, so use Playwright's Chromium.
        channel: CI ? undefined : 'chrome',
        // Chrome would otherwise draw the 3D board on the processor, which takes far longer.
        launchOptions: { args: SOFTWARE ? [] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'] },
      },
    },
    {
      // The game is promoted for iPhones, so Safari's engine gets a smoke pass.
      name: 'webkit',
      grep: /@smoke/,
      use: { ...devices['Desktop Safari'], viewport: { width: 480, height: 640 } },
    },
    {
      name: 'firefox',
      grep: /@smoke/,
      use: { ...devices['Desktop Firefox'], viewport: { width: 480, height: 640 } },
    },
  ],
  webServer: {
    command: 'pnpm build && pnpm start',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !CI,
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
