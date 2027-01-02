import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

// The build runs in the folder of the package.
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/index.server.ts',
    'src/internal.ts',
    'src/internal.server.ts',
    'src/reactivity.ts',
    'src/window.ts',
    'src/devtools.ts',
    'src/query.ts',
    'src/next.ts',
    'src/next-loader.ts',
    'src/next-navigation.ts',
    'src/vite.ts',
    'src/rollup.ts',
    'src/esbuild.ts',
    'src/webpack.ts',
    'src/rspack.ts',
    'src/eslint.ts',
    'src/node.ts',
  ],
  format: ['esm', 'cjs'],
  // One copy of the runtime for all entries, in CommonJS too: state must be shared.
  splitting: true,
  // For `import.meta.url` in the CommonJS build of re-runes/next.
  shims: true,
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
