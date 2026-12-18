import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/internal.ts', 'src/reactivity.ts', 'src/window.ts', 'src/vite.ts', 'src/server.ts', 'src/guarded.ts'],
  format: ['esm', 'cjs'],
  // One copy of the runtime for all entries, in CommonJS too: state must be shared.
  splitting: true,
  dts: true,
  sourcemap: true,
  clean: true,
});
