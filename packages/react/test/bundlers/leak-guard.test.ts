// The guard against writing shared state while a server renders must survive a
// production bundler, however little of the runtime an app uses. package.json says
// that only the entries which call `serverRenderCheck()` have side effects, so that
// a bundler keeps them even when an app imports only names they pass on.
import { rspack } from '@rspack/core';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const source = path('../../src/').replaceAll('\\', '/');

// The entries that package.json lists, from `./dist/x.js` to `src/x.ts`. The shared chunks and
// the main entry are listed too, for the registrations of the render checks (side-effects.test.ts).
const listed = async (): Promise<string[]> => {
  const { sideEffects } = JSON.parse(await readFile(path('../../package.json'), 'utf8')) as {
    sideEffects: string[];
  };
  const names = sideEffects.map((file) => file.replace(/^\.\/dist\/(.*)\.c?js$/, '$1'));
  return [...new Set(names)].filter((name) => name !== 'index' && name !== 'chunk-*');
};

// The runtime in its source, as the tests of the package see it.
const coreSource = path('../../../core/src/').replaceAll('\\', '/');
const core = {
  '@re-runes/core$': `${coreSource}index.ts`,
  '@re-runes/core/reactivity$': `${coreSource}reactivity.ts`,
  '@re-runes/core/reactivity/window$': `${coreSource}window.ts`,
  '@re-runes/core/devtools$': `${coreSource}devtools.ts`,
};

// React's cache(), which remembers a call only while a request renders.
const REACT = `export function cache(fn) {
  let made;
  return () => (globalThis.requestRenders ? (made ??= fn()) : fn());
}`;

/** A production build of `code`, by a bundler that skips what has no side effects. */
async function bundle(name: string, code: string): Promise<{ visit: () => void }> {
  const folder = path(`../../node_modules/.cache/re-runes-leak-guard/${name}/`);
  await mkdir(folder, { recursive: true });
  await writeFile(`${folder}entry.ts`, code.replaceAll('SRC/', source));
  await writeFile(`${folder}react.js`, REACT);
  const entries = await listed();
  const compiler = rspack({
    mode: 'production',
    devtool: false,
    entry: `${folder}entry.ts`,
    output: { path: folder, filename: 'out.js', library: { name: 'app', type: 'var' } },
    resolve: { extensions: ['.ts', '.js'], alias: { react$: `${folder}react.js`, ...core } },
    module: {
      rules: [
        {
          test: (file: string) => entries.some((entry) => file.replaceAll('\\', '/').endsWith(`/src/${entry}.ts`)),
          sideEffects: true,
        },
        { test: /\.ts$/, loader: 'builtin:swc-loader', options: { jsc: { parser: { syntax: 'typescript' } } } },
      ],
    },
    optimization: { minimize: false },
  });
  await new Promise<void>((done, fail) =>
    compiler.run((error, stats) => {
      if (error || stats!.hasErrors()) fail(error ?? new Error(stats!.toString('errors-only')));
      else compiler.close(() => done());
    }),
  );
  return new Function(`${await readFile(`${folder}out.js`, 'utf8')}\nreturn app;`)();
}

const stage = globalThis as { requestRenders?: boolean };
afterEach(() => delete stage.requestRenders);

test.each([
  [
    'only names that the server entry passes on',
    'passed-on',
    `import { proxy } from 'SRC/internal.server';
     const stats = proxy({ visits: 0 });
     export const visit = () => { stats.visits++; };`,
  ],
  [
    'only a reactive built-in',
    'built-in',
    `import { ReactiveSet } from 'SRC/reactivity';
     const seen = new ReactiveSet();
     export const visit = () => { seen.add(seen.size); };`,
  ],
])('a Server Component build that uses %s refuses writes while rendering', { timeout: 60_000 }, async (_, name, code) => {
  const app = await bundle(name, code);
  expect(() => app.visit()).not.toThrow();
  stage.requestRenders = true;
  expect(() => app.visit()).toThrow('module-level state was changed while rendering on the server');
});

test('every entry that calls serverRenderCheck() is listed in sideEffects', async () => {
  const listedEntries = await listed();
  const calling: string[] = [];
  for (const file of await readdir(path('../../src/'))) {
    if (file.endsWith('.ts') && (await readFile(path(`../../src/${file}`), 'utf8')).includes('\nserverRenderCheck();')) {
      calling.push(file.replace(/\.ts$/, ''));
    }
  }
  // The loader of Node has another: it is imported for nothing else.
  expect([...calling, 'node'].sort()).toEqual(listedEntries.sort());
});
