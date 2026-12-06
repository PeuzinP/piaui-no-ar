import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './jornadas-publicas',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    serviceWorkers: 'block',
  },
})