import { defineConfig } from 'vitest/config';

// One run for every package, so they share the processor's threads instead of taking turns.
export default defineConfig({ test: { projects: ['packages/*', 'apps/web'] } });
