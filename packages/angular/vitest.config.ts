import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { transform } from './src/transform.ts';

const src = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

// Rewrites the runes in test/sources and in the classes of the shop example, as the builders do.
function runes() {
  return {
    name: 're-runes:angular',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      return /[\\/]test[\\/]sources[\\/][^?]*\.ts$|[\\/]core[\\/]test[\\/]runes[\\/][^?]*\.rune\.ts$|[\\/]examples[\\/]shop-resource-angular[\\/]src[\\/]app[\\/]shop[\\/][^?]*\.rune\.ts$/.test(id) ? transform(code, id) : null;
    },
  };
}

export default defineConfig({
  plugins: [runes()],
  resolve: {
    alias: [
      // The packages in their source, so that the tests do not need them built.
      { find: /^@re-runes\/core$/, replacement: src('core/src/index.ts') },
      { find: /^@re-runes\/core\/devtools$/, replacement: src('core/src/devtools.ts') },
      { find: /^@re-runes\/core\/reactivity$/, replacement: src('core/src/reactivity.ts') },
      { find: /^@re-runes\/core\/reactivity\/window$/, replacement: src('core/src/window.ts') },
      { find: /^@re-runes\/transform$/, replacement: src('transform/src/index.ts') },
      { find: /^@re-runes\/angular$/, replacement: src('angular/src/index.ts') },
      { find: /^@re-runes\/angular\/internal$/, replacement: src('angular/src/internal.ts') },
      { find: /^@re-runes\/angular\/reactivity$/, replacement: src('angular/src/reactivity.ts') },
      { find: /^@re-runes\/angular\/reactivity\/window$/, replacement: src('angular/src/window.ts') },
      { find: /^@re-runes\/angular\/server$/, replacement: src('angular/src/server.ts') },
    ],
  },
  test: {
    projects: [
      {
        extends: true,
        // The tests that count on the garbage collector (deep-leak.test.ts) need `gc()`.
        test: { name: 'browser', include: ['test/*.test.ts'], exclude: ['test/server.test.ts', 'test/server-warning.test.ts', 'test/api.test.ts'], environment: 'jsdom', setupFiles: ['test/setup.ts'], execArgv: ['--expose-gc'] },
      },
      {
        extends: true,
        // A real server render: TestBed's browser platform would clash with `renderApplication`, so no setup file.
        test: { name: 'server', include: ['test/server.test.ts', 'test/server-warning.test.ts', 'test/api.test.ts'], environment: 'node' },
      },
    ],
  },
});
