import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['json', { outputFile: 'diagnostico/ultima-execucao.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5178',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node server.js',
      cwd: '../backend',
      env: { PORT: '3100' },
      url: 'http://127.0.0.1:3100/health',
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5178 --strictPort --bypass-lock',
      cwd: '../frontend',
      env: {
        API_PROXY_TARGET: 'http://127.0.0.1:3100',
        VITE_API_ORIGIN: '',
      },
      url: 'http://127.0.0.1:5178',
    },
  ],
})
