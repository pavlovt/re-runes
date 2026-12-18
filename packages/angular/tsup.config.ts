import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts', 'src/internal.ts', 'src/reactivity.ts', 'src/window.ts', 'src/server.ts', 'src/devtools.ts'],
    format: ['esm', 'cjs'],
    // One copy of the runtime for all entries, in CommonJS too: state must be shared.
    splitting: true,
    dts: true,
    sourcemap: true,
    // The builders' folder is made by scripts/schemas.mjs before this runs.
    clean: false,
  },
  {
    // Angular loads builders and schematics with `require`.
    entry: {
      'builders/application': 'src/builders/application.ts',
      'builders/dev-server': 'src/builders/dev-server.ts',
      'builders/karma': 'src/builders/karma.ts',
      'builders/unit-test': 'src/builders/unit-test.ts',
      'builders/worker-hook': 'src/builders/worker-hook.ts',
      'builders/transform-hook': 'src/builders/hook.ts',
      'builders/browser': 'src/builders/browser.ts',
      'builders/webpack-dev-server': 'src/builders/webpack-dev-server.ts',
      'builders/webpack-karma': 'src/builders/webpack-karma.ts',
      'schematics/ng-add': 'src/schematics/ng-add.ts',
    },
    format: ['cjs'],
    sourcemap: true,
    clean: false,
    external: [/^@angular/, 'typescript'],
  },
]);
