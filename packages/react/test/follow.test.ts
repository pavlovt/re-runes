// The scanner that finds out which imports of a file reach shared state.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve as resolvePath } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { sharedImports, type Files } from '../src/follow';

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
    const api = "import { createClient } from 'torioki';\nimport { bind } from 'torioki/re-runes/react';\nexport const { query, resource } = bind(createClient());";
    expect(await shared({ '/app/http.ts': api }, "import { query } from './http';")).toEqual(['./http']);
    const scoped = "import { bind } from '@acme/http/re-runes/react';\nexport const bound = bind();";
    expect(await shared({ '/app/http.ts': scoped }, "import { bound } from './http';")).toEqual(['./http']);
    // A file that imports the entry itself is not marked by that: it is compiled for what it does with it.
    expect(await shared({}, "import { query } from 'torioki/re-runes/react';")).toEqual([]);
    const vue = "import { bind } from 'torioki/re-runes/vue';\nexport const bound = bind();";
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
