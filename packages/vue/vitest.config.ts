import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import reRunes from './src/vite.ts';

// What generated code, and code with runes, imports. A leading `/` is the project root.
const core = (file: string) => fileURLToPath(new URL(`../core/src/${file}`, import.meta.url));

export default defineConfig({
  plugins: [reRunes(), vue()],
  resolve: {
    alias: [
      // The packages in their source, so that the tests do not need them built.
      { find: /^@re-runes\/core$/, replacement: core('index.ts') },
      { find: /^@re-runes\/core\/reactivity$/, replacement: core('reactivity.ts') },
      { find: /^@re-runes\/core\/reactivity\/window$/, replacement: core('window.ts') },
      { find: /^@re-runes\/core\/devtools$/, replacement: core('devtools.ts') },
      { find: /^@re-runes\/transform$/, replacement: fileURLToPath(new URL('../transform/src/index.ts', import.meta.url)) },
      { find: /^@re-runes\/vue$/, replacement: '/src/index.ts' },
      { find: /^@re-runes\/vue\/internal$/, replacement: '/src/internal.ts' },
      { find: /^@re-runes\/vue\/guarded$/, replacement: '/src/guarded.ts' },
      { find: /^@re-runes\/vue\/server$/, replacement: '/src/server.ts' },
      { find: /^@re-runes\/vue\/reactivity$/, replacement: '/src/reactivity.ts' },
      { find: /^@re-runes\/vue\/reactivity\/window$/, replacement: '/src/window.ts' },
    ],
  },
  test: {
    include: ['test/*.test.ts'],
    environment: 'jsdom',
  },
});
