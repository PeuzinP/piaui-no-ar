import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './demo',
  workers: 1,
  reporter: 'list',
})