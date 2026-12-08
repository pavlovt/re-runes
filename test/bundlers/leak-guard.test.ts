// The guard against writing shared state while a server renders must survive a
// production bundler, however little of the runtime an app uses. package.json says
// the package has no side effects, so nothing may depend on a module being run.
import { rspack } from '@rspack/core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const source = path('../../src/').replaceAll('\\', '/');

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
  const compiler = rspack({
    mode: 'production',
    devtool: false,
    entry: `${folder}entry.ts`,
    output: { path: folder, filename: 'out.js', library: { name: 'app', type: 'var' } },
    resolve: { extensions: ['.ts', '.js'], alias: { react$: `${folder}react.js` } },
    module: {
      rules: [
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
