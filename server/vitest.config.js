import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node', pool: 'forks', testTimeout: 90000, hookTimeout: 180000, env: { NODE_ENV: 'test', JWT_SECRET: 'test-secret' },
  },
});
