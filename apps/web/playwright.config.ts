import path from 'path';
import { config as load } from 'dotenv';
import { defineConfig } from '@playwright/test';

load({ path: path.resolve(__dirname, '../../.env') });

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://localhost:3000',
    locale: 'bn-IN',
    viewport: { width: 390, height: 844 },
  },
  webServer: [
    {
      command: 'pnpm --filter @rupashree/api exec node dist/main.js',
      url: 'http://localhost:4000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      cwd: path.resolve(__dirname, '../..'),
      env: {
        ...process.env,
        AI_ENABLED: 'false',
        AI_QUEUE: 'inline',
        PORT: '4000',
      },
    },
    {
      command: 'pnpm --filter @rupashree/web exec next start --port 3000',
      url: 'http://localhost:3000/login',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      cwd: path.resolve(__dirname, '../..'),
      env: {
        ...process.env,
        NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
      },
    },
  ],
});
