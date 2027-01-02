// D-21: each file that was transformed had what it imports resolved and read anew, up to all files of the app.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { Looks, scanImports, type Files } from '../src/follow.ts';

const FOLDERS = 30;
const EACH = 20;

/** 600 files in folders, each with a barrel. Each file imports two other barrels. One folder has a rune file. */
function app() {
  const files = new Map<string, string>();
  for (let folder = 0; folder < FOLDERS; folder++) {
    const names = Array.from({ length: EACH }, (_, i) => `f${i}`);
    files.set(`/app/d${folder}/index.ts`, names.map((name) => `export * from './${name}';`).join('\n'));
    for (const [i, name] of names.entries()) {
      // Folders below 20 import each other, the others lead to the rune file.
      const other = folder < 20 ? (folder * 7 + i) % 20 : 20 + ((folder + i) % 10);
      const rune = folder === 25 && i === 0 ? `import { store } from './store.rune';\n` : '';
      files.set(
        `/app/d${folder}/${name}.ts`,
        `${rune}// ${'a comment '.repeat(40)}\nimport { f1 } from '../d${other}';\nexport const ${name}_${folder} = () => f1;`,
      );
    }
  }
  files.set('/app/d25/store.rune.ts', 'export const store = $state({ n: 0 });');
  return files;
}

function counted(all: Map<string, string>) {
  const count = { resolve: 0, read: 0 };
  const watched = new Set<string>();
  const files: Files = {
    async resolve(specifier, folder) {
      count.resolve++;
      const path = join(folder, specifier).replaceAll('\\', '/');
      return [`${path}.ts`, `${path}/index.ts`].find((one) => all.has(one)) ?? null;
    },
    async read(file) {
      count.read++;
      return all.get(file)!;
    },
    watch: (file) => void watched.add(file),
  };
  return { files, count, watched };
}

const scanAll = async (all: Map<string, string>, files: Files, looks: Looks) => {
  const shared: string[] = [];
  for (const [file, code] of all) if ((await scanImports(files, file, code, looks)).shared.size > 0) shared.push(file);
  return shared;
};

describe('D-21: the files of one build share what was resolved and read', () => {
  test('each file is read once, and each import resolved once', { timeout: 30_000 }, async () => {
    const all = app();
    const { files, count } = counted(all);
    const shared = await scanAll(all, files, new Looks());
    const imports = [...all.values()].join('\n').match(/^(import|export \*)/gm)!.length;
    expect(count.read).toBeLessThanOrEqual(all.size);
    expect(count.resolve).toBeLessThanOrEqual(imports);

    // What each one is told is what it was told alone.
    const alone = counted(all);
    for (const file of all.keys()) {
      if (!/f0\.ts$/.test(file)) continue;
      const { shared: own } = await scanImports(alone.files, file, all.get(file)!);
      expect([file, own.size > 0]).toEqual([file, shared.includes(file)]);
    }
  });

  test('all that a file looked into is watched for it, also what another one has read', async () => {
    const all = app();
    const looks = new Looks();
    const first = counted(all);
    await scanImports(first.files, '/app/d1/f0.ts', all.get('/app/d1/f0.ts')!, looks);
    const second = counted(all);
    await scanImports(second.files, '/app/d1/f0.ts', all.get('/app/d1/f0.ts')!, looks);
    expect(second.count).toEqual({ resolve: 0, read: 0 });
    expect(second.watched).toEqual(first.watched);
    expect(second.watched.size).toBeGreaterThan(20);
  });

  test('a change of a file is seen', async () => {
    const all = app();
    const { files } = counted(all);
    const looks = new Looks();
    const look = () => scanImports(files, '/app/d1/f0.ts', all.get('/app/d1/f0.ts')!, looks);
    expect((await look()).shared.size).toBe(0);
    all.set('/app/d7/index.ts', "export * from '../d25/store.rune';");
    looks.changed('/app/d7/index.ts', 'update');
    expect((await look()).shared.size).toBe(1);
    all.set('/app/d7/index.ts', '');
    looks.changed('\\app\\d7\\index.ts', 'update');
    expect((await look()).shared.size).toBe(0);
  });

  test('a file that nobody was told of is found when its importer is written', async () => {
    const all = new Map([['/app/a.ts', "export * from './b';"]]);
    const { files } = counted(all);
    const looks = new Looks();
    const look = () => scanImports(files, '/app/c.tsx', "import { b } from './a';", looks);
    expect((await look()).shared.size).toBe(0);
    // Vite hears of no new file outside its root.
    all.set('/app/b.ts', "import { x } from './x.rune'; export const b = x;");
    expect((await look()).shared.size).toBe(1);
  });

  test('a file that is there later is found, and one that is gone is not', async () => {
    const all = new Map([['/app/a.ts', "export * from './b';"]]);
    const { files } = counted(all);
    const looks = new Looks();
    const look = () => scanImports(files, '/app/c.tsx', "import { b } from './a';", looks);
    expect((await look()).shared.size).toBe(0);
    all.set('/app/b.ts', "import { x } from './x.rune'; export const b = x;");
    looks.changed('/app/b.ts', 'create');
    expect((await look()).shared.size).toBe(1);
    all.delete('/app/b.ts');
    looks.changed('/app/b.ts', 'delete');
    expect((await look()).shared.size).toBe(0);
  });

  test('a read that failed is tried again', async () => {
    const all = new Map([['/app/a.ts', "export * from './x.rune';"]]);
    const { files } = counted(all);
    const looks = new Looks();
    let busy = true;
    const flaky: Files = {
      ...files,
      read: (file) => (busy ? Promise.reject(Object.assign(new Error('busy'), { code: 'EMFILE' })) : files.read(file)),
    };
    const look = () => scanImports(flaky, '/app/c.tsx', "import { b } from './a';", looks);
    await expect(look()).rejects.toThrow('busy');
    busy = false;
    expect((await look()).shared.size).toBe(1);
  });
});

describe('the plugin in a Vite dev server', () => {
  let root = '';
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test('asks once for what many files import, and sees a barrel change', async () => {
    root = mkdtempSync(join(import.meta.dirname, '.follow-'));
    mkdirSync(join(root, 'src'));
    const put = (name: string, code: string) => writeFileSync(join(root, 'src', name), code);
    put('store.rune.ts', 'export const store = $state({ n: 0 });');
    put('leaf.ts', 'export const store = { n: 0 };');
    put('barrel.ts', "export * from './leaf';");
    const names = Array.from({ length: 10 }, (_, i) => `c${i}.tsx`);
    for (const name of names) put(name, "import { store } from './barrel';\nexport const C = () => String(store.n);");
    const asked: string[] = [];
    const { createServer } = await import('vite');
    const { default: reRunes } = await import('../src/vite.ts');
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      appType: 'custom',
      server: { middlewareMode: true, ws: false, watch: { usePolling: true, interval: 30 } },
      optimizeDeps: { noDiscovery: true },
      plugins: [
        {
          name: 'asked',
          enforce: 'pre',
          resolveId: (source, importer) => {
            if (importer?.includes('barrel')) asked.push(source);
          },
        },
        reRunes(),
      ],
    });
    try {
      const codes = () => Promise.all(names.map(async (name) => (await server.transformRequest(`/src/${name}`))!.code));
      for (const code of await codes()) expect(code).not.toContain('useModuleRune');
      // Ours, and once Vite's own for the import in the barrel if it was asked for it.
      expect(asked.length).toBeLessThanOrEqual(2);
      put('barrel.ts', "export * from './store.rune';");
      await expect.poll(async () => (await codes()).every((code) => code.includes('useModuleRune')), { timeout: 10000 }).toBe(true);
    } finally {
      await server.close();
    }
  }, 20000);
});
