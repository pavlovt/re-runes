// The loader against an in-memory project.
import { describe, expect, test } from 'vitest';
import loader, { type LoaderContext } from '../../src/next-loader';

const files: Record<string, string> = {
  '/app/stores/cart.rune.ts': 'export const cart = { n: 0 };',
  '/app/stores/index.ts': "export { cart } from './cart.rune';",
  '/app/stores/all.ts': "export * from './index';",
  '/app/stores/plain.ts': 'export const cart = 1;',
  '/app/stores/typed.ts': "import type { Cart } from './cart.rune';\nexport const cart = 1 as Cart;",
  '/app/stores/two-on-a-line.ts': "import './plain'; export { cart } from './cart.rune';",
  '/app/stores/multiline.ts': "export {\n  cart,\n} from './cart.rune';",
  '/app/stores/renamed/index.rune.ts': 'export const cart = {};',
  '/app/ui/Barrel.tsx': "export { cart } from '../stores/index';",
  '/app/node_modules/lib/index.js': "export { cart } from '../../stores/index';",
  '/app/cycle/a.ts': "import './b';\nexport const cart = 1;",
  '/app/cycle/b.ts': "import './a';",
};

function join(from: string, request: string): string {
  const parts = from.split('/');
  for (const part of request.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function resolve(context: string, request: string): string {
  const base = request.startsWith('.')
    ? join(context, request)
    : request.startsWith('@/')
      ? `/app/${request.slice(2)}`
      : `/app/node_modules/${request}`;
  const found = ['', '.ts', '.tsx', '.js', '/index.ts', '/index.rune.ts', '/index.js']
    .map((end) => base + end)
    .find((path) => path in files);
  if (!found) throw new Error(`cannot resolve ${request}`);
  return found;
}

function run(source: string, resourcePath = '/app/pages/Page.tsx') {
  const dependencies: string[] = [];
  const inputMap = { version: 3 };
  return new Promise<{ code: string; map: unknown; dependencies: string[]; inputMap: unknown }>(
    (done, fail) => {
      const context: LoaderContext = {
        resourcePath,
        async: () => (error, code, map) =>
          error ? fail(error) : done({ code: code!, map, dependencies, inputMap }),
        addDependency: (file) => dependencies.push(file),
        getResolve: () => (from, request, callback) => {
          try {
            callback(null, resolve(from, request));
          } catch (error) {
            callback(error as Error);
          }
        },
        fs: {
          readFile: (file, callback) =>
            file in files ? callback(null, files[file]!) : callback(new Error(`no ${file}`)),
        },
      };
      loader.call(context, source, inputMap);
    },
  );
}

const page = (from: string) =>
  `import { cart } from '${from}';\nexport function Page() {\n  return <p>{cart.n}</p>;\n}`;

const ROUTED = 'useModuleRune($$scope, cart, ["n"])';

describe('finds shared state', () => {
  test.each([
    ['imported directly', '../stores/cart.rune'],
    ['behind a barrel', '../stores'],
    ['behind two barrels', '../stores/all'],
    ['behind an alias', '@/stores'],
    ['among imports on one line', '../stores/two-on-a-line'],
    ['re-exported over several lines', '../stores/multiline'],
    ['when only the resolved file is named .rune', '../stores/renamed'],
  ])('%s', async (_, from) => {
    expect((await run(page(from))).code).toContain(ROUTED);
  });
});

describe('does not rewrite', () => {
  test.each([
    ['plain values', '../stores/plain'],
    ['a type-only import', '../stores/typed'],
    ['what a .tsx file passes on', '../ui/Barrel'],
    ['what a package passes on', 'lib'],
    ['a cycle without state', '../cycle/a'],
    ['an import that cannot be resolved', '../stores/nowhere'],
  ])('%s', async (_, from) => {
    const source = page(from);
    const result = await run(source);
    expect(result.code).toBe(source);
    expect(result.map).toBe(result.inputMap);
  });
});

describe('asks to be rebuilt when a followed file changes', () => {
  test('on the way to state', async () => {
    const { dependencies } = await run(page('../stores/all'));
    expect(dependencies).toEqual(['/app/stores/all.ts', '/app/stores/index.ts']);
  });

  test('also when there is no state yet', async () => {
    expect((await run(page('../stores/plain'))).dependencies).toEqual(['/app/stores/plain.ts']);
  });
});

test('keeps lines where they were', async () => {
  const { code } = await run(page('../stores'));
  expect(code.split('\n')[2]).toContain('return <p>');
});

test('passes on a compile error', async () => {
  const source = "import { $state } from '@re-runes/react';\nconst a = $state(0);";
  await expect(run(source, '/app/pages/a.ts')).rejects.toThrow('must be in a *.rune file');
});

describe('a component that creates state gets a render check', () => {
  const component = (call: string) =>
    [
      "import { cart } from '../stores';",
      "import { cart as plain } from '../stores/plain';",
      `export function Page() { return <p>{${call}}</p>; }`,
    ].join('\n');

  test.each(['cart()', 'new cart()'])('through a barrel: %s', async (call) => {
    expect((await run(component(call))).code).toContain('useRuneScope()');
  });

  test('and not for calling something plain', async () => {
    const source = component('plain()');
    expect((await run(source)).code).toBe(source);
  });
});
