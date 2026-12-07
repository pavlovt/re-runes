import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/internal.ts', 'src/next.ts', 'src/vite.ts'],
  format: ['esm', 'cjs'],
  // One copy of the runtime for all entries, in CommonJS too: state must be shared.
  splitting: true,
  dts: true,
  sourcemap: true,
  clean: true,
});
