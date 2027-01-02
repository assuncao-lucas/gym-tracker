import { defineConfig, devices } from '@playwright/test'

// The app's main paths, in real browsers: npm run test:e2e (which builds the app first). They run
// against a server made up in e2e/fakeServer.ts, never the real one.
const PORT = 4280 // not 4190: Safari refuses that one

// The tests' own dates (a day ago, today) in the phones' time zone: around midnight UTC the two
// would otherwise be on different days
process.env.TZ = 'America/Sao_Paulo'

const phone = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'pt-BR',
  timezoneId: process.env.TZ,
  serviceWorkers: 'block',
} as const

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // a second try in CI only, where the machine is slow; a test that needs it is reported as flaky
  retries: process.env.CI ? 1 : 0,
  // on a computer with many cores, as many WebKit phones at once make its sync too slow for the tests
  workers: process.env.CI ? undefined : 8,
  // WebKit outside a Mac is slow to save (some 40 ms each time, on Windows)
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}/gym-tracker/`,
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    contextOptions: { ...phone, baseURL: `http://127.0.0.1:${PORT}/gym-tracker/` },
  },
  projects: [
    // the engine of Safari, which the iPhone uses
    { name: 'webkit', use: { browserName: 'webkit', userAgent: devices['iPhone 15'].userAgent } },
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
  webServer: { command: 'node e2e/server.mjs', url: `http://127.0.0.1:${PORT}/gym-tracker/`, env: { PORT: String(PORT) }, reuseExistingServer: false },
})
