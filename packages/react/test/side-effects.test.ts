// A bundler drops a file that has no side effects when nothing it exports is used. The shared
// chunks of dist register the render checks at their top level, so package.json has to say that
// they have side effects, or an import like `batch` alone builds an app without the checks.
import * as esbuild from 'esbuild';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { assertBuilt } from './built';

const here = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const react = here('../');
const vue = here('../../vue/');

// The packages as an install has them: real folders in node_modules. A bundler matches the
// patterns of `sideEffects` against the real path of a file, so a symlink to the workspace
// would not test them.
let app = '';

beforeAll(() => {
  assertBuilt();
  if (!existsSync(`${vue}dist`)) throw new Error('packages/vue/dist is missing: run npm run build');
  app = mkdtempSync(`${tmpdir()}/re-runes-side-effects-`);
  for (const [name, from] of [['react', react], ['vue', vue]] as const) {
    const to = `${app}/node_modules/@re-runes/${name}`;
    mkdirSync(to, { recursive: true });
    cpSync(`${from}package.json`, `${to}/package.json`);
    cpSync(`${from}dist`, `${to}/dist`, { recursive: true });
  }
});

afterAll(() => rmSync(app, { recursive: true, force: true }));

// A call at the start of a line: the bundle also holds the functions of the same names, as `function name(`.
const calls = (name: string) => new RegExp(`^${name}\\(`, 'm');

async function bundle(contents: string, conditions: string[] = []): Promise<string> {
  const result = await esbuild.build({
    stdin: { contents, resolveDir: app, loader: 'js' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    treeShaking: true,
    conditions,
    external: ['react', 'react-dom', 'vue', '@vue/*', '@re-runes/core', 'node:*'],
    logLevel: 'silent',
  });
  return result.outputFiles[0]!.text;
}

// Each test bundles with esbuild, the first of which loads it: slow beside the other tests.
describe('React keeps the render checks', { timeout: 30_000 }, () => {
  const shapes: Record<string, string> = {
    'proxy only': `import { proxy } from '@re-runes/react/internal'; console.log(proxy({ a: 1 }).a);`,
    'batch only': `import { batch } from '@re-runes/react'; batch(() => {});`,
    'module state read by a function': `
      import { state } from '@re-runes/react/internal';
      const count = state(0);
      export function read() { return count.v; }
      console.log(read());`,
  };
  for (const [name, source] of Object.entries(shapes)) {
    test(name, async () => {
      const code = await bundle(source);
      expect(code).toMatch(calls('setRenderCheck'));
      expect(code).toMatch(calls('setWriteRenderCheck'));
      expect(code).toMatch(calls('setHydratingCheck'));
    });
  }
});

describe('Vue keeps the server render check', { timeout: 30_000 }, () => {
  test('computed only, for the server', async () => {
    const code = await bundle(
      `import { computed } from '@re-runes/vue/internal/guarded'; console.log(computed(() => 1).value);`,
      ['node'],
    );
    // the registration sits in an `if (SERVER)` block since the Vue request guard
    expect(code).toMatch(/^\s*setServerRenderCheck\(\(\) =>/m);
  });

  test('batch only, for the browser', async () => {
    const code = await bundle(`import { batch } from '@re-runes/vue'; batch(() => {});`);
    expect(code).toMatch(calls('setHydratingCheck'));
  });
});

test('the globs of sideEffects match files of dist', () => {
  expect(readdirSync(`${react}dist`).some((file) => /^chunk-.*\.js$/.test(file))).toBe(true);
  expect(readdirSync(`${vue}dist`).some((file) => /^chunk-.*\.js$/.test(file))).toBe(true);
});

// A computed member name, or a static block, is a side effect to esbuild and webpack: they keep the class.
test('an app that uses ReactiveMap alone has nothing of resource, resourceGroup or persisted', async () => {
  for (const entry of [`${react}dist/reactivity.js`, `${here('../../core/')}dist/reactivity.js`]) {
    const { outputFiles } = await esbuild.build({
      stdin: { contents: `import { ReactiveMap } from ${JSON.stringify(entry)}; console.log(ReactiveMap);`, resolveDir: react },
      bundle: true,
      minify: true,
      format: 'esm',
      write: false,
      external: ['react'],
    });
    const code = outputFiles[0]!.text;
    expect(code).toContain('extends Map');
    for (const text of ['cache key of its answer', 're-runes:clear:', 'BroadcastChannel', 'AbortController', '_reload']) expect(code, text).not.toContain(text);
  }
});

// `fetchClient` and `bindResource` are in the entry of `resource`: an app that uses neither has neither.
test('an app that uses resource alone has nothing of fetchClient, bindResource, pages or keyed', async () => {
  for (const entry of [`${react}dist/reactivity.js`, `${vue}dist/reactivity.js`, `${here('../../core/')}dist/reactivity.js`]) {
    const build = (names: string) =>
      esbuild.build({
        stdin: { contents: `import { ${names} } from ${JSON.stringify(entry)}; console.log(${names});`, resolveDir: react },
        bundle: true,
        minify: true,
        format: 'esm',
        write: false,
        external: ['react', 'vue', '@vue/*'],
      });
    const alone = (await build('resource')).outputFiles[0]!.text;
    expect(alone).toContain('cache key of its answer');
    // What the messages of `pages` and `keyed` say, and a name that only they have.
    for (const text of ['gave the cursor', 'loadingMore', 'was asked for a key']) expect(alone, `${entry}: ${text}`).not.toContain(text);
    // The name of the error of `fetchClient`, its `accept` header, and the client's `follow` of a bound resource.
    for (const text of ['HttpError', 'application/json', '.follow?.(']) expect(alone, `${entry}: ${text}`).not.toContain(text);
    const both = (await build('bindResource, fetchClient')).outputFiles[0]!.text;
    for (const text of ['HttpError', 'application/json', '.follow?.(']) expect(both, `${entry}: ${text}`).toContain(text);
    for (const text of ['gave the cursor', 'loadingMore']) expect(both, `${entry}: ${text}`).not.toContain(text);
    const paged = (await build('bindPages, keyed')).outputFiles[0]!.text;
    for (const text of ['gave the cursor', 'loadingMore', 'was asked for a key']) expect(paged, `${entry}: ${text}`).toContain(text);
  }
});
