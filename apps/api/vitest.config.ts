import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/globalSetup.ts'],
    setupFiles: ['test/setupEnv.ts'],
    // Integration tests share one database; run files sequentially.
    fileParallelism: false,
    // Remote database (Supabase): setup hooks make dozens of round trips.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
