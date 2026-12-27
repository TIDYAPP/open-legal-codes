import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'web/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**', 'packages/**'],
  },
});
