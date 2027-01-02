// D-20: `include` and `exclude`, in the plugin of each bundler and in Next.js.
import { join, resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { withReRunes } from '../src/next';
import loader from '../src/next-loader';
import { fileFilter, plainOptions, type Options } from '../src/options';
import rollup from '../src/rollup';
import { transform } from '../src/transform';
import vite from '../src/vite';

const component = `
  import { ui } from './ui.rune';
  import { b } from './actions';
  export function Page() { return <p>{ui.name}</p>; }`;
const file = (path: string) => resolve(path);

const ways: Record<string, (options: Options | undefined, path: string) => Promise<unknown>> = {
  'the Vite plugin': (options, path) => run(vite(options).find((one) => one.name === 're-runes'), path),
  'the Rollup plugin': (options, path) => run(rollup(options), path),
  'the Next.js loader, by webpack': (options, path) => {
    const config: any = withReRunes({}, options);
    return load(config.webpack({}, {}).module.rules[0].use[0].options, path);
  },
  'the Next.js loader, by Turbopack': (options, path) => {
    const config: any = withReRunes({}, options);
    const given = config.turbopack.rules['*.tsx'].loaders[0].options;
    // Turbopack hands over plain data.
    return load(JSON.parse(JSON.stringify(given)), path);
  },
};

async function run(plugin: any, path: string) {
  const context = { addWatchFile: vi.fn(), resolve: async () => null };
  return (await plugin.transform.handler.call(context, component, path)) ?? null;
}

function load(options: unknown, path: string) {
  return new Promise((done, fail) => {
    const context = {
      resourcePath: path,
      getOptions: () => options,
      async: () => (error: Error | null, code?: string) => (error ? fail(error) : done(code === component ? null : code)),
      addDependency: vi.fn(),
      getResolve: () => (_: string, __: string, callback: any) => callback(null, false),
      fs: { readFile: vi.fn() },
    };
    loader.call(context as never, component);
  });
}

describe.each(Object.entries(ways))('%s', (_, compile) => {
  test.each<[string, Options | undefined, string, boolean]>([
    ['no options', undefined, 'src/legacy/Page.tsx', true],
    ['an excluded folder by a regular expression', { exclude: /legacy/ }, 'src/legacy/Page.tsx', false],
    ['a file beside it', { exclude: /legacy/ }, 'src/new/Page.tsx', true],
    ['an excluded folder by its path', { exclude: 'src/legacy' }, 'src/legacy/deep/Page.tsx', false],
    ['one of a list', { exclude: [/other/, './src/legacy/'] }, 'src/legacy/Page.tsx', false],
    ['a file that is not included', { include: 'src/new' }, 'src/legacy/Page.tsx', false],
    ['a file that is', { include: ['src/new'] }, 'src/new/Page.tsx', true],
    ['a file that is both', { include: 'src', exclude: 'src/legacy' }, 'src/legacy/Page.tsx', false],
  ])('%s', async (_name, options, path, compiled) => {
    expect((await compile(options, file(path))) !== null).toBe(compiled);
  });
});

describe('a path', () => {
  const root = resolve('/app');
  const matches = (path: string, name: string) => fileFilter(plainOptions({ include: path }, root))(join(root, name));
  test.each([
    ['src/a', 'src/a/b.ts', true],
    ['src/a', 'src/ab.ts', false],
    ['src/a.ts', 'src/a.ts', true],
    ['src/a.ts', 'src/axts', false],
    ['src/*.ts', 'src/a.ts', true],
    ['src/*.ts', 'src/a/b.ts', false],
    ['**/old/**', 'src/x/old/b.ts', true],
    ['**/*.{test,spec}.tsx', 'src/a.spec.tsx', true],
    ['**/*.{test,spec}.tsx', 'src/a.tsx', false],
    ['src/(group)/[id]', 'src/(group)/[id]/page.tsx', true],
    ['src/**/a.ts', 'src/a.ts', true],
    ['src', 'other/src/a.ts', false],
    ['.', 'src/a.ts', true],
    ['./', 'src/a.ts', true],
    ['././src', 'src/a.ts', true],
    ['src/./a.ts', 'src/a.ts', true],
    ['src/old/../a.ts', 'src/a.ts', true],
    ['../*/src', 'src/a.ts', true],
  ])('%s and %s: %s', (path, name, expected) => {
    expect(matches(path, name)).toBe(expected);
  });

  test('of a file written with backslashes, and a `g` that would make every second answer wrong', () => {
    const wanted = fileFilter(plainOptions({ exclude: /src\/old\//g }, root));
    expect([1, 2, 3].map(() => wanted('C:\\app\\src\\old\\a.ts'))).toEqual([false, false, false]);
  });

  test('with a brace that is not closed is refused', () => {
    expect(() => vite({ exclude: 'src/{a,b' })).toThrow('re-runes: a path of `include` or `exclude` has a `{` with no `}`: src/{a,b');
  });

  test.each([[''], [5], [{}]])('%j is refused', (pattern) => {
    expect(() => vite({ exclude: pattern as never })).toThrow('re-runes: `exclude` takes a path');
  });
});

// The read threw in the render where a test had mocked the module in part.
describe('an import that only event handlers use is not read in the render', () => {
  const compiled = (body: string) =>
    transform(
      `import { $state } from '@re-runes/react';
       import { a, b } from './actions';
       export function Page() { let n = $state(0); ${body} }`,
      'Page.tsx',
      { marked: true, shared: new Set(['./actions']) },
    )!.code;
  const reads = (code: string) => /useModule\w+\(\$\$scope, b\b/.test(code);

  test.each([
    ['in the prop', 'return <button onClick={() => b(n)} />;'],
    ['in a function that only such props name', 'const click = () => b(n); return <button onClick={click} onBlur={click} />;'],
    ['in a function declaration', 'function click() { b(n); } return <button onClick={click} />;'],
  ])('%s', (_, body) => {
    expect(reads(compiled(body))).toBe(false);
  });

  test.each([
    ['also called in the render', 'const click = () => b(n); return <button onClick={click}>{click()}</button>;'],
    ['given to another prop', 'const click = () => b(n); return <List format={click} onClick={click} />;'],
    ['a render callback by its name', 'return <List onRenderItem={() => b(n)} />;'],
    ['one that gives elements', 'return <List onItem={() => <i>{b(n)}</i>} />;'],
  ])('but it is where the function is %s', (_, body) => {
    expect(reads(compiled(body))).toBe(true);
  });
});
