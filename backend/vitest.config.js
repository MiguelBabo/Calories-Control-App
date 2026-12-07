import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    globalSetup: ['tests/globalSetup.js'],
    // Integration tests share one database, so files must not run in parallel.
    fileParallelism: false,
    env: { NODE_ENV: 'test' },
  },
});
