import { transformAsync } from '@babel/core';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sharedImports, type Files } from './src/follow.ts';
import { transform } from './src/transform/index.ts';

const FIXTURE = /[\\/]test[\\/]react[\\/](fixtures|sources)[\\/][^?]*\.tsx$/;
// The shop examples are tested here too (their classes are what the tests of test/react/runes/shop-examples.test.tsx run).
const SOURCE = /[\\/]test[\\/]react[\\/]sources[\\/][^?]*\.tsx?$|[\\/]core[\\/]test[\\/]runes[\\/][^?]*\.rune\.ts$|[\\/]examples[\\/]shop-(resource|tanstack)[\\/]src[\\/]shop[\\/][^?]*\.rune\.ts$/;

// What generated code, and code with runes, imports. A leading `/` is the project root.
const core = (file: string) => fileURLToPath(new URL(`../core/src/${file}`, import.meta.url));

const packageAliases = [
  // The runtime in its source, so that the tests do not need it built.
  { find: /^@re-runes\/core$/, replacement: core('index.ts') },
  { find: /^@re-runes\/core\/reactivity$/, replacement: core('reactivity.ts') },
  { find: /^@re-runes\/core\/reactivity\/window$/, replacement: core('window.ts') },
  { find: /^@re-runes\/core\/devtools$/, replacement: core('devtools.ts') },
  { find: /^@re-runes\/react$/, replacement: '/src/index.ts' },
  { find: /^@re-runes\/react\/internal$/, replacement: '/src/internal.ts' },
  { find: /^@re-runes\/react\/reactivity$/, replacement: '/src/reactivity.ts' },
  { find: /^@re-runes\/react\/reactivity\/window$/, replacement: '/src/window.ts' },
  { find: /^@re-runes\/react\/query$/, replacement: '/src/query.ts' },
  { find: /^@re-runes\/react\/devtools$/, replacement: '/src/devtools.ts' },
  { find: /^@re-runes\/react\/next\/navigation$/, replacement: '/src/next-navigation.ts' },
  { find: /^next\/navigation$/, replacement: '/test/react/stubs/next-navigation.ts' },
];

/** The files of the fixtures, for the scan of imports: a relative import of a `.ts` file beside the importer. */
const onDisk: Files = {
  resolve: async (specifier, folder) => {
    const file = `${folder.replaceAll('\\', '/')}/${specifier.replace(/^\.\//, '')}.ts`;
    return specifier.startsWith('./') && existsSync(file) ? file : null;
  },
  read: (file) => readFile(file, 'utf8'),
  watch: () => {},
};

// Rewrites the runes in test/react/sources, as the bundler plugin will.
function runesTransform() {
  return {
    name: 're-runes:transform',
    enforce: 'pre' as const,
    async transform(code: string, id: string) {
      if (!SOURCE.test(id)) return null;
      // The fixtures of a resource bound in a plain file are scanned as a bundler does, for what the scan finds there.
      if (!/bound-plain/.test(id)) return transform(code, id);
      const shared = await sharedImports(onDisk, id, code);
      return transform(code, id, { marked: shared.size > 0, shared });
    },
  };
}

// Runs React Compiler over the test components. Any bail-out fails the import,
// and the names it did compile are exported so that a test can check them.
function reactCompiler() {
  return {
    name: 're-runes:react-compiler',
    enforce: 'pre' as const,
    async transform(code: string, id: string) {
      if (!FIXTURE.test(id)) return null;
      const compiled: string[] = [];
      const out = await transformAsync(code, {
        filename: id,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        parserOpts: { plugins: ['jsx', 'typescript'] },
        plugins: [
          [
            'babel-plugin-react-compiler',
            {
              panicThreshold: 'all_errors',
              logger: {
                logEvent(_file: string, event: { kind: string; fnName?: string | null }) {
                  if (event.kind === 'CompileSuccess' && event.fnName) compiled.push(event.fnName);
                },
              },
            },
          ],
        ],
      });
      return {
        code: `${out!.code}\nexport const __reactCompiler = ${JSON.stringify(compiled)};\n`,
        map: out!.map,
      };
    },
  };
}

// With runes: true, the tests get the components in sources/, written with runes,
// in place of the hand-written ones in fixtures/.
const react = (name: string, { compiler = false, runes = false }) => ({
  plugins: [...(runes ? [runesTransform()] : []), ...(compiler ? [reactCompiler()] : [])],
  resolve: {
    // The shop examples have a React of their own once they are installed, and one page can have only one.
    dedupe: ['react', 'react-dom', '@tanstack/react-query'],
    alias: [
      ...packageAliases,
      ...(runes
        ? [
            {
              find: /^\.\/fixtures\/(?!store$)(.*)$/,
              replacement: '/test/react/sources/$1',
            },
          ]
        : []),
    ],
  },
  oxc: { jsx: { runtime: 'automatic' as const } },
  test: {
    name,
    // test/react/runes/ holds tests of what has no hand-written counterpart.
    include: [runes ? 'test/react/**/*.test.tsx' : 'test/react/*.test.tsx'],
    environment: 'jsdom',
    setupFiles: ['test/react/setup.ts'],
    provide: { compiler },
  },
});

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: packageAliases },
        test: {
          name: 'node',
          include: ['test/*.test.ts', 'test/{bundlers,next,transform}/*.test.ts'],
          environment: 'node',
          // For the garbage collection tests.
          execArgv: ['--expose-gc'],
        },
      },
      react('react', {}),
      react('react-compiler', { compiler: true }),
      react('runes', { runes: true }),
      react('runes-compiler', { runes: true, compiler: true }),
    ],
  },
});
