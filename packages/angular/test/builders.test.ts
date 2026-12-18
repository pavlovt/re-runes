import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { install, mistakes } from '../src/builders/hook.ts';
import { wrap } from '../src/builders/wrap.ts';
import { ngAdd } from '../src/schematics/ng-add.ts';

// jsdom's import.meta.url is not a file: URL. Tests run from the package.
const root = process.cwd();
const ts = createRequire(join(root, 'package.json'))('typescript') as { sys: { readFile(file: string): string | undefined } };
const original = ts.sys.readFile;
const dir = mkdtempSync(join(tmpdir(), 're-runes-'));
const write = (name: string, text: string) => {
  const file = join(dir, name);
  writeFileSync(file, text);
  return file;
};

afterAll(() => {
  ts.sys.readFile = original;
  rmSync(dir, { recursive: true, force: true });
});

describe('the hook on what TypeScript reads', () => {
  install(root);

  it('turns off parallel compilation, which would run in a worker that is not patched', () => {
    expect(process.env['NG_BUILD_PARALLEL_TS']).toBe('0');
  });

  it('transforms a file that imports the package', () => {
    const file = write('a.ts', `import { $state } from '@re-runes/angular';\nexport class A { n = $state(1); }\n`);
    const text = ts.sys.readFile(file)!;
    expect(text).toContain('#n = $$ref(1)');
    expect(text).toContain("from '@re-runes/angular/internal'");
  });

  it('leaves other files, declaration files and other types alone', () => {
    const source = `import { $state } from '@re-runes/angular';\nlet n = $state(1);\n`;
    expect(ts.sys.readFile(write('b.ts', 'export const b = 1;\n'))).toBe('export const b = 1;\n');
    expect(ts.sys.readFile(write('c.d.ts', source))).toBe(source);
    expect(ts.sys.readFile(write('d.json', source))).toBe(source);
  });

  it('keeps a mistake, reads the file as written and forgets it when the file is right', () => {
    const bad = `import { $state } from '@re-runes/angular';\nlet { a } = $state({});\n`;
    const file = write('e.ts', bad);
    expect(ts.sys.readFile(file)).toBe(bad);
    expect(mistakes.get(file)).toMatch(/cannot be destructured/);
    writeFileSync(file, `import { $state } from '@re-runes/angular';\nexport class A { n = $state(1); }\n`);
    ts.sys.readFile(file);
    expect(mistakes.has(file)).toBe(false);
  });
});

describe('wrap', () => {
  const context = () => ({ workspaceRoot: root, logger: { error: vi.fn() } });

  // Not Angular's own build, which esbuild will not load in this environment.
  const fake = () => ({}) as never;

  async function* results() {
    yield { success: true };
    yield { success: true };
  }

  async function all(iterable: AsyncIterable<unknown>) {
    const out: unknown[] = [];
    for await (const result of iterable) out.push(result);
    return out;
  }

  it('passes results on when there is no mistake', async () => {
    mistakes.clear();
    expect(await all(wrap(context() as never, results, fake))).toEqual([{ success: true }, { success: true }]);
  });

  it('fails results and logs the message while a file has a mistake', async () => {
    mistakes.set('x.ts', 're-runes: broken');
    const c = context();
    const out = (await all(wrap(c as never, results, fake))) as { success: boolean; error: string }[];
    expect(out.map((r) => r.success)).toEqual([false, false]);
    expect(out[0]!.error).toBe('re-runes: broken');
    expect(c.logger.error).toHaveBeenCalledWith('re-runes: broken');
    mistakes.clear();
  });
});

describe('ng add', () => {
  const tree = (workspace: unknown) => {
    let content = JSON.stringify(workspace);
    return {
      exists: (p: string) => p === 'angular.json',
      read: () => Buffer.from(content),
      overwrite: (_: string, text: string) => void (content = text),
      get content() {
        return JSON.parse(content);
      },
    };
  };

  it('changes the builders of the application, the dev server and the tests, and only those', () => {
    const t = tree({
      projects: {
        app: {
          architect: {
            build: { builder: '@angular/build:application' },
            serve: { builder: '@angular/build:dev-server' },
            test: { builder: '@angular/build:unit-test' },
            karma: { builder: '@angular/build:karma' },
            i18n: { builder: '@angular/build:extract-i18n' },
          },
        },
      },
    });
    ngAdd()(t);
    expect(t.content.projects.app.architect).toEqual({
      build: { builder: '@re-runes/angular:application' },
      serve: { builder: '@re-runes/angular:dev-server' },
      test: { builder: '@re-runes/angular:unit-test' },
      karma: { builder: '@re-runes/angular:karma' },
      i18n: { builder: '@angular/build:extract-i18n' },
    });
  });

  it('says so when there is nothing to change', () => {
    expect(() => ngAdd()(tree({ projects: { app: { architect: { build: { builder: 'other:builder' } } } } }))).toThrow(/nothing to change/);
  });
});

describe('builders.json', () => {
  const builders = JSON.parse(readFileSync(join(root, 'builders.json'), 'utf8')).builders as Record<string, { implementation: string; schema: string }>;

  it('has a source file, a built file and a copied schema for each builder, and ng add maps each one', () => {
    const schemas = readFileSync(join(root, 'scripts/schemas.mjs'), 'utf8');
    const tsup = readFileSync(join(root, 'tsup.config.ts'), 'utf8');
    for (const [name, builder] of Object.entries(builders)) {
      expect(existsSync(join(root, 'src/builders', `${name}.ts`)), name).toBe(true);
      expect(builder.implementation).toBe(`./dist/builders/${name}.cjs`);
      expect(builder.schema).toBe(`./dist/builders/${name}.schema.json`);
      expect(schemas, name).toContain(`'${name}'`);
      expect(tsup, name).toContain(`'builders/${name}'`);
    }
    expect(Object.keys(builders).sort()).toEqual(['application', 'dev-server', 'karma', 'unit-test']);
  });
});
