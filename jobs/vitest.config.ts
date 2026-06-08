import { defineConfig } from 'vitest/config';
import path from 'path';

// Load root .env file so tests have access to all environment variables
import { config } from 'dotenv';
config({ path: path.resolve(__dirname, '../.env'), override: true });

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/automation.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    // Integration tests against real worker/Supabase/Redis need more than 5s
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      reporter: ['text', 'json', 'html'],
      include: [
        '../packages/core/src/**/*.ts',
        'processors/**/*.ts',
        'schedulers/**/*.ts',
      ],
    },
  },
  resolve: {
    alias: [
      { find: /^@outreach\/core\/src\/(.*)$/, replacement: path.resolve(__dirname, '../packages/core/src/$1') },
      { find: /^@outreach\/shared\/src\/(.*)$/, replacement: path.resolve(__dirname, '../packages/shared/src/$1') },
      { find: /^@outreach\/core$/, replacement: path.resolve(__dirname, '../packages/core/src') },
      { find: /^@outreach\/shared$/, replacement: path.resolve(__dirname, '../packages/shared/src') },
    ],
  },
});
