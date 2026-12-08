import { defineConfig } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

if (!process.env.PIAUI_E2E_DATA_DIR) {
  const pasta = mkdtempSync(join(tmpdir(), 'piaui-e2e-'))
  process.env.PIAUI_E2E_DATA_DIR = pasta
  process.once('exit', () => rmSync(pasta, { recursive: true, force: true }))
}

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
      env: {
        PORT: '3100',
        PIAUI_DATA_DIR: process.env.PIAUI_E2E_DATA_DIR,
        GITHUB_ACTIONS_OFFLINE: '1',
        MONITOR_AO_INICIAR: '0',
        MONITOR_PERIODICO: '0',
      },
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
