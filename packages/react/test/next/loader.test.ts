// The loader against an in-memory project.
import { afterEach, describe, expect, test } from 'vitest';
import loader, { type LoaderContext } from '../../src/next-loader';

const files: Record<string, string> = {
  '/app/stores/cart.rune.ts': 'export const cart = { n: 0 };',
  '/app/stores/index.ts': "export { cart } from './cart.rune';",
  '/app/stores/all.ts': "export * from './index';",
  '/app/lib/constants.ts': "export const ROLES = { a: 'a' };\nexport const made = make();",
  '/app/stores/plain.ts': 'export const cart = 1;',
  '/app/stores/typed.ts': "import type { Cart } from './cart.rune';\nexport const cart = 1 as Cart;",
  '/app/stores/two-on-a-line.ts': "import './plain'; export { cart } from './cart.rune';",
  '/app/stores/multiline.ts': "export {\n  cart,\n} from './cart.rune';",
  '/app/stores/renamed/index.rune.ts': 'export const cart = {};',
  '/app/ui/Barrel.tsx': "export { cart } from '../stores/index';",
  '/app/node_modules/lib/index.js': "export { cart } from '../../stores/index';",
  '/app/cycle/a.ts': "import './b';\nexport const cart = 1;",
  '/app/cycle/b.ts': "import './a';",
  // The resolver finds these, but no file is there, as for a virtual module.
  '/app/virtual/config.ts': "",
};
const missing = new Set(['/app/virtual/config.ts']);
// What reading a followed file gives instead of its text, by path.
const failures: Record<string, Error & { code?: string }> = {};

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

function run(source: string, resourcePath = '/app/pages/Page.tsx', inputMap: unknown = { version: 3 }) {
  const dependencies: string[] = [];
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
            file in failures
              ? callback(failures[file]!)
              : file in files && !missing.has(file)
              ? callback(null, files[file]!)
              : callback(Object.assign(new Error(`ENOENT: no ${file}`), { code: 'ENOENT' })),
        },
      };
      loader.call(context, source, inputMap);
    },
  );
}

const page = (from: string) =>
  `import { cart } from '${from}';\nexport function Page() {\n  return <p>{cart.n}</p>;\n}`;

const ROUTED = 'useModuleRune($$scope, cart, ["n"])';

test("a file that names another package's entry for re-runes is compiled as if it named the one of React", async () => {
  const rune = (entry: string) =>
    `import { $state } from '@re-runes/core/runes';\nimport { bind } from '${entry}';\nexport const cart = $state({ n: 0 });\nexport const { query } = bind();`;
  const named = await run(rune('some-package/re-runes/react'), '/app/stores/api.rune.ts');
  const neutral = await run(rune('some-package/re-runes'), '/app/stores/api.rune.ts');
  expect(neutral.code).toBe(named.code);
  expect(neutral.code).toContain("'some-package/re-runes/react'");
  // A component that gets such state from a plain file.
  const reads = async (entry: string) => {
    files['/app/stores/http.ts'] = `import { bind } from '${entry}';\nexport const cart = bind();`;
    try {
      return (await run(page('../stores/http'))).code;
    } finally {
      delete files['/app/stores/http.ts'];
    }
  };
  expect(await reads('some-package/re-runes')).toBe(await reads('some-package/re-runes/react'));
  expect(await reads('some-package/re-runes')).toContain(ROUTED);
});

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
    ['a followed file that cannot be read (ENOENT)', '../virtual/config'],
  ])('%s', async (_, from) => {
    const source = page(from);
    const result = await run(source);
    expect(result.code).toBe(source);
    expect(result.map).toBe(result.inputMap);
  });
});

describe('a followed file that cannot be read', () => {
  const fail = (code?: string) => {
    failures['/app/stores/plain.ts'] = Object.assign(new Error('read failed'), code ? { code } : {});
  };
  afterEach(() => {
    delete failures['/app/stores/plain.ts'];
  });

  test.each([['ENOENT'], ['ENOTDIR'], [undefined]])('is a module with no runes, for code %s', async (code) => {
    fail(code);
    const source = page('../stores/plain');
    expect((await run(source)).code).toBe(source);
  });

  test.each([['EMFILE'], ['EACCES'], ['EISDIR'], ['EBUSY']])('fails the build for code %s', async (code) => {
    fail(code);
    await expect(run(page('../stores/plain'))).rejects.toThrow('read failed');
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

describe('a source map from an earlier loader', () => {
  // Each line of the file comes from the same line of Original.tsx.
  const earlier = {
    version: 3,
    file: 'Page.tsx',
    sources: ['Original.tsx'],
    sourcesContent: ['original'],
    names: [],
    mappings: 'AAAA;AACA;AACA;AACA',
  };

  test('is built on, when the file is rewritten', async () => {
    const { map } = await run(page('../stores'), '/app/pages/Page.tsx', earlier);
    expect((map as { sources: string[] }).sources).toEqual(['Original.tsx']);
  });

  test('is passed on as it is when the file is not', async () => {
    const { map } = await run(page('../stores/plain'), '/app/pages/Page.tsx', earlier);
    expect(map).toBe(earlier);
  });

  test('that cannot be read does not stop the build', async () => {
    const { code, map } = await run(page('../stores'), '/app/pages/Page.tsx', { version: 3, mappings: 7 });
    expect(code).toContain(ROUTED);
    expect((map as { sources: string[] }).sources).toEqual(['/app/pages/Page.tsx']);
  });
});

test('leaves a file of a package alone, as Turbopack before 15.3 may give it', async () => {
  const source = page('../stores');
  const { code, dependencies } = await run(source, '/app/node_modules/lib/Page.tsx');
  expect(code).toBe(source);
  expect(dependencies).toEqual([]);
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

test('an imported constant is left as it is written, and its file is watched', async () => {
  const { code, dependencies } = await run(
    "import { cart } from '../stores/cart.rune';\nimport { ROLES, made } from '@/lib/constants';\n" +
      'export function Page() { return <p title={ROLES.a}>{cart.n}{made.x}</p>; }',
  );
  expect(code).toContain('title={ROLES.a}');
  expect(code).toContain('useModuleRune($$scope, made, ["x"])');
  expect(dependencies).toContain('/app/lib/constants.ts');
});
