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
