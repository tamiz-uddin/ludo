import { defineConfig } from 'vitest/config';

// One run for every package, so they share the processor's threads instead of taking turns.
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/web'],
    // Report only, no thresholds yet: `pnpm coverage` writes text to the terminal and
    // an lcov file under coverage/ for tools that read one.
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: './coverage',
      exclude: [
        '**/node_modules/**',
        '**/test/**',
        '**/e2e/**',
        '**/*.config.*',
        // Packed neural-network weights are data, not code worth covering.
        'packages/ai/src/*-weights.ts',
      ],
    },
  },
});
