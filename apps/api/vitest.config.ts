import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.ts'],
    fileParallelism: false,
    hookTimeout: 40_000,
    testTimeout: 30_000,
  },
});
