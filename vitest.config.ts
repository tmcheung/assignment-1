import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Test against messaging-core sources, so tests don't depend on a prior build.
    alias: { '@coop/messaging-core': fileURLToPath(new URL('./packages/messaging-core/src/index.ts', import.meta.url)) },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'services/*/src/**/*.test.ts'],
  },
});
