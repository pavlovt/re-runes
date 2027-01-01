// The scanner that finds out which imports of a file reach shared state.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve as resolvePath } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { constantImports, scanImports, sharedImports, type Files } from '../src/follow';

/** An in-memory project: `files` by path, and what `resolve` finds by specifier. */
function project(files: Record<string, string>, resolves: Record<string, string | null>) {
  const asked: { specifier: string; folder: string }[] = [];
  const watched: string[] = [];
  const found: Files = {
    async resolve(specifier, folder) {
      asked.push({ specifier, folder });
      return specifier in resolves ? resolves[specifier]! : null;
    },
    async read(file) {
      if (!(file in files)) throw new Error(`no ${file}`);
      return files[file]!;
    },
    watch: (file) => void watched.push(file),
  };
  return { found, asked, watched };
}

const page = "import { cart } from './barrel';";
const barrel = (code: string) => ({ '/app/barrel.ts': code });
const resolves = { './barrel': '/app/barrel.ts', './x.rune': '/app/x.rune.ts' };

describe('comments', () => {
  test('a quote in a comment inside a multiline import does not hide it', async () => {
    const { found } = project(
      barrel("export {\n  a, // it's here\n  b, /* (and \"there\") */\n} from './x.rune';"),
      resolves,
    );
    expect([...(await sharedImports(found, '/app/page.tsx', page))]).toEqual(['./barrel']);
  });

  test('a block comment holding an export does not mark the barrel', async () => {
    const { found } = project(barrel("/*\nexport { a } from './x.rune';\n*/\nexport const b = 1;"), resolves);
    expect((await sharedImports(found, '/app/page.tsx', page)).size).toBe(0);
  });

  test('a line comment holding an export does not mark the barrel', async () => {
    const { found } = project(barrel("export const b = 1; // export { a } from './x.rune';"), resolves);
    expect((await sharedImports(found, '/app/page.tsx', page)).size).toBe(0);
  });

  test('comment markers inside strings and escapes are left alone', async () => {
    const { found } = project(
      barrel("export const url = 'http://a/*';\nconst re = /\\/*/;\nexport { a } from './x.rune';"),
      resolves,
    );
    expect([...(await sharedImports(found, '/app/page.tsx', page))]).toEqual(['./barrel']);
  });

  test('a comment in the importing file does not make an import of it', async () => {
    const { found } = project(barrel("export { a } from './x.rune';"), resolves);
    const code = "// import { cart } from './barrel';\nimport './other';";
    expect((await sharedImports(found, '/app/page.tsx', code)).size).toBe(0);
  });
});

describe('the window state of the package', () => {
  test('a barrel that re-exports @re-runes/react/reactivity/window leads to shared state', async () => {
    const { found } = project(
      barrel("export { innerWidth } from '@re-runes/react/reactivity/window';"),
      {
        ...resolves,
        '@re-runes/react/reactivity/window': '/app/node_modules/@re-runes/react/dist/window.js',
      },
    );
    expect([...(await sharedImports(found, '/app/page.tsx', page))]).toEqual(['./barrel']);
  });

  test('a direct import of it is left to the transform, which knows it', async () => {
    const { found } = project({}, {});
    const code = "import { innerWidth } from '@re-runes/react/reactivity/window';";
    expect((await sharedImports(found, '/app/page.tsx', code)).size).toBe(0);
  });

  test('other exports of the package do not mark a barrel', async () => {
    const { found } = project(barrel("export { ReactiveMap } from '@re-runes/react/reactivity';"), {
      ...resolves,
      '@re-runes/react/reactivity': '/app/node_modules/@re-runes/react/dist/reactivity.js',
    });
    expect((await sharedImports(found, '/app/page.tsx', page)).size).toBe(0);
  });
});

describe('file extensions', () => {
  test.each(['.cts', '.cjs'])('follows a %s file', async (extension) => {
    const { found } = project(
      { [`/app/barrel${extension}`]: "export { a } from './x.rune';" },
      { ...resolves, './barrel': `/app/barrel${extension}` },
    );
    expect([...(await sharedImports(found, '/app/page.tsx', page))]).toEqual(['./barrel']);
  });
});

describe('paths', () => {
  test('a file in a Windows folder is resolved from that folder', async () => {
    const { found, asked } = project({}, {});
    await sharedImports(found, 'C:\\app\\ui\\Page.tsx', "import './a';");
    expect(asked.map((a) => a.folder)).toEqual(['C:\\app\\ui']);
  });

  test('a file in the root of a Windows drive is resolved from the root', async () => {
    const { found, asked } = project({}, {});
    await sharedImports(found, 'C:\\Page.tsx', "import './a';");
    expect(asked.map((a) => a.folder)).toEqual(['C:\\']);
  });

  test('a file in a folder with forward slashes on a Windows drive', async () => {
    const { found, asked } = project({}, {});
    await sharedImports(found, 'C:/app/Page.tsx', "import './a';");
    expect(asked.map((a) => a.folder)).toEqual(['C:/app']);
  });

  test('a file in the root of a posix filesystem is resolved from the root', async () => {
    const { found, asked } = project({}, {});
    await sharedImports(found, '/Page.tsx', "import './a';");
    expect(asked.map((a) => a.folder)).toEqual(['/']);
  });
});

describe('the same barrel for many files', () => {
  test('is read each time, because a file may have changed, but scanned once per content', async () => {
    const { found, watched } = project(barrel("export { a } from './x.rune';"), resolves);
    for (let i = 0; i < 3; i++) {
      expect((await sharedImports(found, `/app/page${i}.tsx`, page)).size).toBe(1);
    }
    expect(watched).toEqual(['/app/barrel.ts', '/app/barrel.ts', '/app/barrel.ts']);
  });

  test('a barrel that changed is looked at again', async () => {
    const files = barrel("export { a } from './x.rune';");
    const { found } = project(files, resolves);
    expect((await sharedImports(found, '/app/page.tsx', page)).size).toBe(1);
    files['/app/barrel.ts'] = 'export const a = 1;';
    expect((await sharedImports(found, '/app/page.tsx', page)).size).toBe(0);
  });
});

describe('packages', () => {
  const root = mkdtempSync(join(tmpdir(), 're-runes-follow-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  // A workspace package that the app reaches through node_modules.
  const workspace = join(root, 'workspace', 'pkg');
  const app = join(root, 'app');
  mkdirSync(workspace, { recursive: true });
  mkdirSync(join(app, 'node_modules'), { recursive: true });
  writeFileSync(join(workspace, 'barrel.ts'), "export { a } from './x.rune';");
  writeFileSync(join(workspace, 'x.rune.ts'), 'export const a = {};');
  symlinkSync(workspace, join(app, 'node_modules', 'pkg'), 'junction');
  mkdirSync(join(app, 'node_modules', 'plain'), { recursive: true });
  writeFileSync(join(app, 'node_modules', 'plain', 'barrel.ts'), "export { a } from './x.rune';");
  writeFileSync(join(app, 'node_modules', 'plain', 'x.rune.ts'), 'export const a = {};');

  const files = (target: string): Files => ({
    async resolve(specifier, folder) {
      if (specifier === 'pkg' || specifier === 'plain') return join(app, 'node_modules', specifier, 'barrel.ts');
      return specifier === target ? target : resolvePath(folder, `${specifier}.ts`);
    },
    read: (file) => readFile(file, 'utf8'),
    watch: () => {},
  });

  test('a rune file in a symlinked workspace package is followed', async () => {
    const shared = await sharedImports(files(''), join(app, 'page.tsx'), "import { a } from 'pkg';");
    expect([...shared]).toEqual(['pkg']);
  });

  test('an installed package is not looked into', async () => {
    const shared = await sharedImports(files(''), join(app, 'page.tsx'), "import { a } from 'plain';");
    expect(shared.size).toBe(0);
  });
});

// What `bindResource` gives makes shared state where it is called, and the compiler cannot know it by a name.
describe('a file that binds a resource', () => {
  const http = "import { bindResource, fetchClient } from '@re-runes/react/reactivity';\nexport const resource = bindResource(fetchClient());";
  const where = { './http': '/app/http.ts', './store': '/app/store.ts' };
  const shared = async (files: Record<string, string>, code: string) =>
    [...(await sharedImports(project(files, where).found, '/app/page.tsx', code))];

  test('is taken for shared state, and so is a plain file that imports it', async () => {
    const files = { '/app/http.ts': http, '/app/store.ts': "import { resource } from './http';\nexport const todos = resource(() => '/todos');" };
    expect(await shared(files, "import { todos } from './store';")).toEqual(['./store']);
    expect(await shared(files, "import { resource } from './http';")).toEqual(['./http']);
  });

  test('with a type argument, and from the entry for every framework', async () => {
    const code = "import { bindResource } from '@re-runes/core/runes/reactivity';\nexport const resource = bindResource<string>(client);";
    const paged = "import { bindPages } from '@re-runes/react/reactivity';\nexport const pages = bindPages(client);";
    expect(await shared({ '/app/http.ts': code }, "import { resource } from './http';")).toEqual(['./http']);
    expect(await shared({ '/app/http.ts': paged }, "import { pages } from './http';")).toEqual(['./http']);
  });

  test('not for the name in a comment, or with no import of the entry', async () => {
    const commented = "import { resource } from '@re-runes/react/reactivity';\n// bindResource(client) would do\nexport const a = 1;";
    expect(await shared({ '/app/http.ts': commented }, "import { a } from './http';")).toEqual([]);
    const other = "import { bindResource } from './mine';\nexport const a = bindResource(1);";
    expect(await shared({ '/app/http.ts': other }, "import { a } from './http';")).toEqual([]);
  });

  test("a plain file that uses another package's entry for re-runes is taken for shared state", async () => {
    const api = "import { createClient } from 'getby.js';\nimport { bind } from 'getby.js/re-runes/react';\nexport const { query, resource } = bind(createClient());";
    expect(await shared({ '/app/http.ts': api }, "import { query } from './http';")).toEqual(['./http']);
    const scoped = "import { bind } from '@acme/http/re-runes/react';\nexport const bound = bind();";
    expect(await shared({ '/app/http.ts': scoped }, "import { bound } from './http';")).toEqual(['./http']);
    // A file that imports the entry itself is not marked by that: it is compiled for what it does with it.
    expect(await shared({}, "import { query } from 'getby.js/re-runes/react';")).toEqual([]);
    const vue = "import { bind } from 'getby.js/re-runes/vue';\nexport const bound = bind();";
    expect(await shared({ '/app/http.ts': vue }, "import { bound } from './http';")).toEqual([]);
  });

  // A bundler gives the scanner what is on the disk, where the entry has no framework yet.
  test('so is one that names the entry for every framework, as if it named the one of React', async () => {
    for (const entry of ['some-package/re-runes', '@acme/http/re-runes']) {
      const file = `import { bind } from '${entry}';\nexport const { query } = bind();`;
      expect(await shared({ '/app/http.ts': file }, "import { query } from './http';")).toEqual(['./http']);
      expect(await shared({}, `import { query } from '${entry}';`)).toEqual([]);
    }
    // A folder of the app with that name is a folder.
    const folder = "import { bind } from './re-runes';\nexport const bound = bind();";
    expect(await shared({ '/app/http.ts': folder }, "import { bound } from './http';")).toEqual([]);
  });

  test('the entry in a linked package is found by the name that the compiler sees', async () => {
    const { found, asked } = project({ '/some-package/react.ts': "export * from './state.rune';" }, { 'some-package/re-runes/react': '/some-package/react.ts' });
    const names = async (entry: string) => [...(await sharedImports(found, '/app/page.tsx', `import { state } from '${entry}';`))];
    expect(await names('some-package/re-runes')).toEqual(await names('some-package/re-runes/react'));
    expect(await names('some-package/re-runes')).toEqual(['some-package/re-runes/react']);
    expect(asked.map(({ specifier }) => specifier)).not.toContain('some-package/re-runes');
  });
});

// U-6: a component reads its imports through a hook, which React Compiler refuses where it takes a constant only.
describe('the exports of a file that are plain data', () => {
  /** Whether `value`, exported as `X`, is found to be. */
  async function isPlain(content: string, name = 'X') {
    const { found } = project({ '/app/constants.ts': content }, { './constants': '/app/constants.ts' });
    const constants = await constantImports(found, '/app/a.tsx', `import { ${name} } from './constants';`);
    return constants.get('./constants')?.has(name) ?? false;
  }

  test.each([
    "'a'",
    '1',
    '-1',
    '60 * 60',
    'null',
    '/a/g',
    '`${globalThis.origin}/q`',
    'process.env.X',
    "process.env.X || 'x'",
    "{ a: 'a', b: { c: [1, 2] } }",
    "{ a: 'a' } as const",
    "Object.freeze({ a: 'a' })",
    "[{ name: 'id', type: 'string' }]",
    '{ ...Y, b: Y.a }',
    'Y',
  ])('%s is', async (value) => {
    expect(await isPlain(`const Y = { a: 1 };\nexport const X: unknown = ${value};`)).toBe(true);
  });

  // Each may be state, or a place that state is put into.
  test.each([
    'make()',
    'new Map()',
    '{}',
    '[]',
    '{ cart: null }',
    '{ cart: undefined }',
    '{ a: make() }',
    '{ get a() { return 1; } }',
    '{ a: () => 1 }',
    '() => 1',
    'make',
    'other',
    'Z',
  ])('%s is not', async (value) => {
    const file = `import { make } from './make';\nlet other = 1;\nconst Z = { a: 1 }; Z.a = make();\nexport const X = ${value};`;
    expect(await isPlain(file)).toBe(false);
  });

  test('a variable is not, nor a list that its file adds to, nor a name that is not there', async () => {
    expect(await isPlain('export let X = 1;')).toBe(false);
    expect(await isPlain('export const X = [1]; X.push(make());')).toBe(false);
    expect(await isPlain('export const Y = 1;')).toBe(false);
    expect(await isPlain('export const X = ;')).toBe(false);
  });

  // A frozen component says nothing, and a compile error does: what may be written to is not plain data.
  test.each([
    ['given to a function', 'install(X);'],
    ['given to a function in a function', 'export function start() { install(X); }'],
    ['a part of it given to a function', 'install(X.b);'],
    ['an alias of a part of it', 'const alias = X.b; alias.cart = cart;'],
    ['an alias in a function', 'function f() { const alias = X; alias.cart = cart; }'],
    ['an alias through `any`', 'const alias = X as any; alias.cart = cart;'],
    ['an alias of an alias', 'const one = { X }; const two = [one]; install(two);'],
    ['written through `any`', '(X as any).cart = cart;'],
    ['written at a key', 'X[name] = cart;'],
    ['written in a pattern', '[X.cart] = [cart];'],
    ['written in an object pattern', '({ cart: X.cart } = { cart });'],
    ['written by a loop', 'for (X.cart of [cart]);'],
    ['written where it is empty', 'X.a ||= cart;'],
    ['Object.assign', 'Object.assign(X, { cart });'],
    ['Object.assign of a part', 'Object.assign(X.b, { cart });'],
    ['merge() of a library', 'merge(X, { cart });'],
    ['Reflect.set', "Reflect.set(X, 'cart', cart);"],
    ['a method by its name', "X.b['push'](cart);"],
    ['its values, which are objects', 'Object.values(X).forEach((one) => (one.cart = cart));'],
    ['taken apart', 'const { b } = X; b.cart = cart;'],
    ['returned', 'export const get = () => X;'],
  ])('an object is not when its file lets go of it: %s', async (_, use) => {
    expect(await isPlain(`export const X = { a: 'a', b: { c: 1 } };\n${use}`)).toBe(false);
    expect(await isPlain(`export const X = { a: 'a', b: { c: 1 } } as const;\n${use}`)).toBe(false);
    // What it is made of is the same object.
    expect(await isPlain(`const Y = { a: 'a', b: { c: 1 } };\nexport const X = Y;\n${use}`)).toBe(false);
    expect(await isPlain(`export const X = { a: 'a', b: { c: 1 } };\nconst Z = X;\n${use.replaceAll('X', 'Z')}`)).toBe(false);
  });

  test.each([
    ['a type', 'export type Role = (typeof X)[keyof typeof X]; let role: typeof X.a;'],
    ['a value that is no object', 'install(X.a, X.b.c, X.a.length); const { length } = X.a;'],
    ['a copy', 'install({ ...X.b });'],
    ['a list of its keys', 'install(Object.keys(X)); install(Object.values(X.b));'],
    ['a comparison', "if (X.b === other || 'a' in X || typeof X === 'object') install();"],
    ['a constant made of it', 'export const Y = { [X.a]: X.b, d: [X] };'],
    ['an export', 'export { X as Z }; export default X;'],
    ['frozen later', 'Object.freeze(X); for (const key in X) install(key);'],
  ])('and it is when its file only reads it: %s', async (_, use) => {
    expect(await isPlain(`export const X = { a: 'a', b: { c: 1 } };\n${use}`)).toBe(true);
  });

  test('a string or a number is, whatever is done with it, and so is a frozen object of those', async () => {
    expect(await isPlain("export const X = 'a'; install(X);")).toBe(true);
    expect(await isPlain("export const X = Object.freeze({ a: 'a' }); install(X);")).toBe(true);
    expect(await isPlain('export const X = Object.freeze({ a: { b: 1 } }); install(X);')).toBe(false);
    expect(await isPlain("const Y = { a: 'a' }; install(Y); export const X = Object.freeze(Y);")).toBe(false);
  });

  test('a list and an expression that its file only reads', async () => {
    expect(await isPlain("export const X = ['a']; export const has = (a: string) => X.includes(a);")).toBe(true);
    expect(await isPlain('export const X = /a/; export const has = (a: string) => X.test(a);')).toBe(true);
    expect(await isPlain("export const X = ['a']; export const add = (a: string) => X.push(a);")).toBe(false);
    expect(await isPlain("export const X = ['a']; X.forEach((_, i, all) => (all[i] = cart));")).toBe(false);
  });

  // Each was looked at again for each name that leads to it.
  test('constants that are made of each other take no time', async () => {
    const list = (count: number, one: (i: number) => string) => Array.from({ length: count }, (_, i) => one(i)).join('\n');
    const theme = [
      `const colors = { ${list(200, (i) => `c${i}: '#${i}',`)} };`,
      `const X = { ${list(400, (i) => `t${i}: colors.c${i % 200},`)} };`,
      list(200, (i) => `export const u${i} = X.t${i} + colors.c${i};`),
      'export { X };',
    ].join('\n');
    const chain = `const n0 = { a: 1 };\n${list(10, (i) => `const n${i + 1} = { a: n${i}, b: n${i}, c: n${i}, d: n${i} };`)}\nexport const X = n10;`;
    const start = performance.now();
    expect(await isPlain(theme)).toBe(true);
    expect(await isPlain(theme, 'u7')).toBe(true);
    expect(await isPlain(chain)).toBe(true);
    expect(performance.now() - start).toBeLessThan(1000);
  }, 60_000);

  test('constants that are made of each other in a circle are not', async () => {
    expect(await isPlain('export const X = { a: Y }; const Y = { b: X };')).toBe(false);
    expect(await isPlain('const Y = { b: X.a }; export const X = { a: Y.b };')).toBe(false);
    expect(await isPlain('export const X = X;')).toBe(false);
  });

  test('an enum is not when it is also a namespace, or its file lets go of it', async () => {
    expect(await isPlain("export enum X { a = 'a' } export namespace X { export const cart = make(); }")).toBe(false);
    expect(await isPlain("export enum X { a = 'a' } (X as any).cart = cart;")).toBe(false);
    expect(await isPlain("export enum X { a = 'a' } install(X);")).toBe(false);
    expect(await isPlain("export enum X { a = 'a' } install(X.a, Object.values(X));")).toBe(true);
  });

  // What the file exports itself is what an import gets, not the one of the same name behind an `export *`.
  test.each([
    'export const X = make();',
    'export let X = make();',
    'export function X() {}',
    'export class X {}',
    'export const { X } = make();',
    'export const [a, { b: X = 1 }, ...rest] = make();',
    "import { X } from './make';\nexport { X };",
    "export * as X from './make';",
    'export namespace X { export const a = make(); }',
  ])('a name that a file exports itself is not looked for behind its `export *`: %s', async (own) => {
    const { found } = project(
      { '/app/index.ts': `export * from './c';\nexport * from './d.json';\n${own}`, '/app/c.ts': 'export const X = 1;', '/app/d.json': '{}' },
      { './index': '/app/index.ts', './c': '/app/c.ts', './d.json': '/app/d.json' },
    );
    expect(await constantImports(found, '/app/a.tsx', "import { X } from './index';")).toEqual(new Map());
  });

  test('a data file behind `export *` does not make a name plain data', async () => {
    const { found } = project(
      { '/app/index.ts': "export * from './d.json';\nexport * from './e';", '/app/e.ts': 'export const X = make();', '/app/d.json': '{}' },
      { './index': '/app/index.ts', './e': '/app/e.ts', './d.json': '/app/d.json' },
    );
    expect(await constantImports(found, '/app/a.tsx', "import { X } from './index';")).toEqual(new Map());
  });

  test('an enum and a default export are', async () => {
    expect(await isPlain("export enum X { a = 'a' }")).toBe(true);
    const { found } = project({ '/app/c.ts': "export default { a: 'a' };" }, { './c': '/app/c.ts' });
    expect(await constantImports(found, '/app/a.tsx', "import c from './c';")).toEqual(new Map([['./c', new Set(['default'])]]));
  });

  test('also through files that pass them on, under another name, and in a circle', async () => {
    const { found } = project(
      {
        '/app/index.ts': "export { ROLES as X, make } from './c';\nexport * from './circle';\nexport * from './d';",
        '/app/circle.ts': "export * from './index';\nexport { Q } from './index';",
        '/app/c.ts': "export const ROLES = { a: 'a' };\nexport const make = () => 1;",
        '/app/d.ts': 'export const D = 1;',
      },
      { './index': '/app/index.ts', './circle': '/app/circle.ts', './c': '/app/c.ts', './d': '/app/d.ts' },
    );
    const constants = await constantImports(found, '/app/a.tsx', "import { X as Y, make, D, Q, type T } from './index';");
    expect(constants).toEqual(new Map([['./index', new Set(['X', 'D'])]]));
  });

  test('a CSS module and JSON are; an installed package is not looked into', async () => {
    const { found } = project(
      { '/app/node_modules/p/index.js': 'export const X = 1;' },
      { './a.module.css': '/app/a.module.css', './b.json': '/app/b.json', p: '/app/node_modules/p/index.js' },
    );
    const code = "import styles from './a.module.css';\nimport b from './b.json';\nimport { X } from 'p';";
    expect([...(await constantImports(found, '/app/a.tsx', code)).keys()]).toEqual(['./a.module.css', './b.json']);
  });

  test('are looked for only in a file that is rewritten, and each file is found once for both looks', async () => {
    const files = { '/app/c.ts': "import './x.rune';\nexport const X = 1;" };
    const { found, asked } = project(files, { './c': '/app/c.ts', './x.rune': '/app/x.rune.ts' });
    const both = await scanImports(found, '/app/a.tsx', "import { X } from './c';");
    expect(both).toEqual({ shared: new Set(['./c']), constants: new Map([['./c', new Set(['X'])]]) });
    expect(asked.filter(({ specifier }) => specifier === './c')).toHaveLength(1);

    const plain = project({ '/app/c.ts': 'export const X = 1;' }, { './c': '/app/c.ts' });
    expect((await scanImports(plain.found, '/app/a.tsx', "import { X } from './c';")).constants.size).toBe(0);
  });
});
