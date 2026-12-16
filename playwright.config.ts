import { defineConfig, devices } from '@playwright/test';

// Its own port: the tests never run against a dev server that happens to be open on 4200.
const BASE_URL = 'http://localhost:4300';
const isCI = !!process.env['CI'];

/** `npm run test:e2e`: the user journeys in a browser, against the local Supabase stack. */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/support/global-setup.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  // No retries: a journey that passes only sometimes must show up, not turn green.
  retries: 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      // The four board columns stand side by side only above 1415px (board.scss); the
      // device's own 1280px would test the stacked layout.
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // The production build plus config/local/config.json (angular.json, configuration `e2e`).
    command: 'npx ng serve --configuration e2e',
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
