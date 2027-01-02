import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

// The build runs in the folder of the package.
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  entry: ['src/index.ts', 'src/reactivity.ts', 'src/window.ts', 'src/devtools.ts', 'src/testing.ts', 'src/vite.ts', 'src/runes.ts', 'src/runes-reactivity.ts', 'src/runes-window.ts'],
  format: ['esm', 'cjs'],
  // One copy of the runtime for all entries, in CommonJS too: state must be shared.
  splitting: true,
  dts: true,
  sourcemap: true,
  clean: true,
  // Each build says which it is, for the warning about two copies of the package.
  esbuildOptions(options, { format }) {
    options.define = {
      ...options.define,
      __RE_RUNES_VERSION__: JSON.stringify(version),
      __RE_RUNES_FORMAT__: JSON.stringify(format),
    };
  },
});
