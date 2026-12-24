import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['services/test/*.unit.test.ts'] } },
      { test: { name: 'api', include: ['services/test/*.api.test.ts'], globalSetup: ['tools/aws-local.ts'],
                fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 } },
      { test: { name: 'infra', include: ['infra/test/*.test.ts'], testTimeout: 120_000, hookTimeout: 120_000 } },
    ],
  },
});
