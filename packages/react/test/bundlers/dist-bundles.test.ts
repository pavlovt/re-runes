// What side-effects.test.ts holds for esbuild, for Rollup and webpack: an app bundled from `dist`
// keeps the registrations of the render checks, whatever little of the runtime it imports. Each
// bundler decides by its own rules what a file with no used export costs, so each is run.
import { transform } from '../../src/transform';
import * as rollup from 'rollup';
import webpack from 'webpack';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { assertBuilt } from './../built';

const here = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const packages = { react: here('../../'), vue: here('../../../vue/') };

// The packages as an install has them: real folders in node_modules, since a bundler matches the
// patterns of `sideEffects` against the real path of a file.
let app = '';

beforeAll(() => {
  assertBuilt();
  if (!existsSync(`${packages.vue}dist`)) throw new Error('packages/vue/dist is missing: run npm run build');
  app = mkdtempSync(`${tmpdir()}/re-runes-dist-bundles-`);
  for (const [name, from] of Object.entries(packages)) {
    const to = `${app}/node_modules/@re-runes/${name}`;
    mkdirSync(to, { recursive: true });
    cpSync(`${from}package.json`, `${to}/package.json`);
    cpSync(`${from}dist`, `${to}/dist`, { recursive: true });
  }
});

afterAll(() => rmSync(app, { recursive: true, force: true }));

const EXTERNAL = /^(react|react-dom|vue|@vue\/.*|@re-runes\/core(\/.*)?|node:.*)$/;

// --- Rollup has no resolver of its own, and `sideEffects` is read by a plugin: this is the part of
// @rollup/plugin-node-resolve that matters here, the exports map and `moduleSideEffects`.
interface Manifest {
  exports: Record<string, unknown>;
  sideEffects?: boolean | string[];
}

const manifest = (name: string): Manifest =>
  JSON.parse(readFileSync(`${app}/node_modules/@re-runes/${name}/package.json`, 'utf8')) as Manifest;

function target(entry: unknown, conditions: string[]): string | undefined {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return undefined;
  for (const [key, value] of Object.entries(entry)) {
    if (key === 'default' || conditions.includes(key)) {
      const found = target(value, conditions);
      if (found) return found;
    }
  }
  return undefined;
}

function hasSideEffects(file: string): boolean {
  const match = /\/node_modules\/@re-runes\/([^/]+)\/(.*)$/.exec(file.replaceAll('\\', '/'));
  if (!match) return true;
  const { sideEffects } = manifest(match[1]!);
  if (!Array.isArray(sideEffects)) return sideEffects !== false;
  return sideEffects.some((glob) => {
    const pattern = glob.replace(/^\.\//, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*');
    return new RegExp(`^${pattern}$`).test(match[2]!);
  });
}

function resolver(conditions: string[]): rollup.Plugin {
  return {
    name: 'resolve-installed',
    resolveId(source, importer) {
      if (EXTERNAL.test(source)) return { id: source, external: true };
      let file: string | undefined;
      const bare = /^@re-runes\/([^/]+)(\/.*)?$/.exec(source);
      if (bare) {
        const sub = bare[2] ? `.${bare[2]}` : '.';
        const path = target(manifest(bare[1]!).exports[sub], ['import', ...conditions]);
        file = path && resolve(`${app}/node_modules/@re-runes/${bare[1]}`, path);
      } else if (importer && source.startsWith('.')) file = resolve(dirname(importer), source);
      return file ? { id: file, moduleSideEffects: hasSideEffects(file) } : null;
    },
  };
}

async function withRollup(entry: string, conditions: string[]): Promise<string> {
  const build = await rollup.rollup({
    input: entry,
    plugins: [resolver(conditions)],
    treeshake: true,
    onwarn: () => {},
  });
  const { output } = await build.generate({ format: 'esm' });
  return output.map((chunk) => (chunk.type === 'chunk' ? chunk.code : '')).join('\n');
}

function withWebpack(entry: string, conditions: string[]): Promise<string> {
  const out = `${entry}.out`;
  return new Promise((done, fail) => {
    webpack(
      {
        mode: 'production',
        context: app,
        entry,
        target: 'node',
        devtool: false,
        // `registerCopy` sits in a block for `NODE_ENV !== 'production'`: keep the test of it
        optimization: { minimize: false, nodeEnv: false },
        output: { path: out, filename: 'main.js', library: { type: 'commonjs2' } },
        externals: [({ request }, callback) => (request && EXTERNAL.test(request) ? callback(undefined, `commonjs ${request}`) : callback())],
        resolve: { conditionNames: ['import', 'module', ...conditions, 'default'], modules: [`${app}/node_modules`] },
        stats: 'none',
        infrastructureLogging: { level: 'none' },
      },
      (error, stats) => {
        if (error) return fail(error);
        if (stats?.hasErrors()) return fail(new Error(stats.toString({ errors: true, all: false })));
        done(readFileSync(`${out}/main.js`, 'utf8'));
      },
    );
  });
}

const bundlers = { Rollup: withRollup, webpack: withWebpack } as const;

let counter = 0;
function write(source: string): string {
  const file = `${app}/entry-${counter++}.js`;
  writeFileSync(file, source);
  return file;
}

// A call, not the function that is called: `function name(` and `.name(` are not registrations.
// webpack calls what it takes from an external module as `(0, namespace.name)(`.
const calls = (name: string) => new RegExp(`(?<!function\\s)((?<![\\w$.])|\\(0,\\s*[\\w$]+\\.)${name}\\)?\\(`);

// The state of a module, compiled as an app has it, and read by a plain function.
const compiled = transform(
  `import { $state } from '@re-runes/react';\nlet count = $state(0);\nexport function read() { return count; }\nconsole.log(read());\n`,
  'count.rune.ts',
)!.code;

const REACT = ['setRenderCheck', 'setWriteRenderCheck', 'setHydratingCheck', 'registerCopy'];
// What each shape has to keep. `reactivity` has no render of its own: it holds the check of the server only.
const reactShapes: Record<string, [string, string[]]> = {
  'proxy only': [`import { proxy } from '@re-runes/react/internal'; console.log(proxy({ a: 1 }).a);`, REACT],
  'computed only': [`import { computed } from '@re-runes/react/internal'; console.log(computed(() => 1).v);`, REACT],
  'batch only': [`import { batch } from '@re-runes/react'; batch(() => {});`, REACT],
  'untrack only': [`import { untrack } from '@re-runes/react'; console.log(untrack(() => 1));`, REACT],
  'ReactiveSet only': [
    `import { ReactiveSet } from '@re-runes/react/reactivity'; console.log(new ReactiveSet([1]).size);`,
    ['setServerRenderCheck'],
  ],
  'module state read by a plain function': [compiled, REACT],
};

// The first bundle of each bundler also loads it, which takes long beside the other tests.
describe.each(Object.entries(bundlers))('%s', { timeout: 30_000 }, (_, bundle) => {
  describe.each(Object.entries(reactShapes))('React, %s', (_shape, [source, expected]) => {
    test('keeps the registrations', async () => {
      const code = await bundle(write(source), []);
      for (const name of expected) expect(code, name).toMatch(calls(name));
    });
  });

  describe('Vue', () => {
    test('computed only, for the server, keeps the server render check', async () => {
      const code = await bundle(
        write(`import { computed } from '@re-runes/vue/internal/guarded'; console.log(computed(() => 1).value);`),
        ['node'],
      );
      expect(code).toMatch(calls('setServerRenderCheck'));
    });

    // `batch` comes from a chunk, so the bare import of the chunk that registers the check
    // goes with `index.js` unless `index.js` is in `sideEffects`, as it is for React.
    test('batch only keeps the hydrating check', async () => {
      const code = await bundle(write(`import { batch } from '@re-runes/vue'; batch(() => {});`), []);
      expect(code).toMatch(calls('setHydratingCheck'));
    });
  });
});
