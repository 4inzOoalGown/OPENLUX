import { defineConfig } from 'vite';

// Bundles the engine tests into one Node script: npm test
export default defineConfig({
  build: {
    ssr: 'tests/engine.test.ts',
    outDir: 'tests/.out',
    emptyOutDir: true,
    target: 'node20',
    rollupOptions: { output: { format: 'es', entryFileNames: 'engine.test.mjs' } },
  },
});
