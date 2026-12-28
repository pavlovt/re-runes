import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
    const declarations = `import '@re-runes/angular/reactivity';\nexport declare const a: number;\n`;
    expect(ts.sys.readFile(write('c.d.mts', declarations))).toBe(declarations);
    expect(ts.sys.readFile(write('c.d.cts', declarations))).toBe(declarations);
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

// The worker thread of Angular's compilation has its own `typescript`: `worker-hook.cjs` is preloaded
// there and patches it when it is first required. Run here as a process, from the built package.
describe('the hook in a worker', () => {
  const built = join(root, 'dist/builders');
  const run = (script: string) =>
    execFileSync(process.execPath, ['--require', join(built, 'worker-hook.cjs'), '-e', script], { cwd: root, encoding: 'utf8' });

  // The built hook is what runs here: one that is missing, or older than its sources (this package and the
  // transform that it bundles), is not the code under test.
  beforeAll(() => {
    const newest = (dir: string) =>
      Math.max(0, ...readdirSync(dir, { recursive: true }).map((name) => join(dir, String(name))).filter((file) => statSync(file).isFile()).map((file) => statSync(file).mtimeMs));
    const hook = join(built, 'worker-hook.cjs');
    if (!existsSync(hook) || statSync(hook).mtimeMs < Math.max(newest(join(root, 'src')), newest(join(root, '../transform/src')))) {
      throw new Error('packages/angular/dist is missing or older than src: run npm run build');
    }
  });

  it('transforms a file that imports the package, and refuses one with a mistake', () => {
    const good = write('w1.ts', `import { $state } from '@re-runes/angular';\nexport class A { n = $state(1); }\n`);
    const bad = write('w2.ts', `import { $state } from '@re-runes/angular';\nlet { a } = $state({});\n`);
    const out = run(`const ts = require('typescript'); console.log(JSON.stringify([ts.sys.readFile(${JSON.stringify(good)}), ts.sys.readFile(${JSON.stringify(bad)})]))`);
    const [compiled, refused] = JSON.parse(out) as [string, string];
    expect(compiled).toContain('#n = $$ref(1)');
    expect(refused).toContain('const reRunesMistake: never = "re-runes:');
    expect(refused).toContain('cannot be destructured');
  });

  // `node --max-old-space-size=4096 ng build`: the compiler's workers are made from the built hook, in a process
  // that has the flags of `nodeFlags`. The script says what a worker got as its `execArgv`.
  const preload = join(built, 'worker-hook.cjs');
  const workerArgs = (nodeFlags: string[], options: string, installs = 1) => {
    const script = write(
      'make-worker.cjs',
      `
      const hook = ${JSON.stringify(join(built, 'transform-hook.cjs'))};
      for (let i = 0; i < ${installs}; i++) {
        // A second bundle has a copy of the hook of its own.
        delete require.cache[hook];
        require(hook).install(${JSON.stringify(root)});
      }
      const { Worker } = require('node:worker_threads');
      const worker = new Worker('require("node:worker_threads").parentPort.postMessage(process.execArgv)', { eval: true, ${options} });
      worker.on('message', (args) => { console.log(JSON.stringify(args)); });
      worker.on('error', (error) => { console.log('error ' + error.message); });
      `,
    );
    const out = execFileSync(process.execPath, [...nodeFlags, script], { cwd: root, encoding: 'utf8' }).trim();
    return out.startsWith('error') ? out : (JSON.parse(out) as string[]);
  };

  it('makes a worker when node has options that a worker refuses', () => {
    // Each of these is refused by `new Worker` on its own: they are what the hook has to leave out.
    const v8 = ['--max-old-space-size=4096', '--max-semi-space-size=16', '--stack-size=900', '--expose-gc'];
    for (const flag of v8) {
      expect(() => new Worker('', { eval: true, execArgv: [flag] }), flag).toThrow(/ERR_WORKER_INVALID_EXEC_ARGV|invalid execArgv/);
    }
    // And these are not, so a worker keeps them. `install` from src has already patched `Worker` in this
    // process, so these workers also get a preload path that does not exist: this only shows that
    // `new Worker` does not throw at once.
    const kept = ['--enable-source-maps', '--no-warnings', '--conditions=development'];
    for (const flag of kept) {
      const worker = new Worker('', { eval: true, execArgv: [flag] });
      worker.on('error', () => {});
      void worker.terminate();
    }
    expect(workerArgs([...v8, ...kept], '')).toEqual([...kept, '--require', preload]);
  });

  it('keeps the preload when a refused option has its value as the next argument', () => {
    // `node --title foo`: `foo` has to go with `--title`, or the worker takes it for the end of the options and drops `--require`.
    expect(workerArgs(['--title', 'foo', '--no-warnings'], '')).toEqual(['--no-warnings', '--require', preload]);
    expect(workerArgs(['--title', 'foo'], '')).toEqual(['--require', preload]);
  });

  it('gives the preload once, when the hook is installed again or the caller has it', () => {
    expect(workerArgs(['--enable-source-maps'], '', 2)).toEqual(['--enable-source-maps', '--require', preload]);
    expect(workerArgs([], `execArgv: ['--require', ${JSON.stringify(preload)}]`)).toEqual(['--require', preload]);
    expect(workerArgs([], `execArgv: [${JSON.stringify(`--require=${preload}`)}]`)).toEqual([`--require=${preload}`]);
  });

  it('passes the execArgv that the caller gave as it is, with the preload added', () => {
    expect(workerArgs(['--max-old-space-size=4096'], `execArgv: ['--no-warnings']`)).toEqual(['--no-warnings', '--require', preload]);
    expect(workerArgs(['--no-warnings'], `execArgv: []`)).toEqual(['--require', preload]);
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

  it('takes the results of an observable, as the webpack builders give them, and its error', async () => {
    const observable = (values: unknown[], error?: Error) => () => ({
      subscribe(observer: { next(v: unknown): void; error(e: unknown): void; complete(): void }) {
        queueMicrotask(() => {
          for (const value of values) observer.next(value);
          if (error) observer.error(error);
          else observer.complete();
        });
        return { unsubscribe() {} };
      },
    });
    mistakes.clear();
    expect(await all(wrap(context() as never, observable([{ success: true }, { success: true }]) as never, fake))).toEqual([{ success: true }, { success: true }]);
    await expect(all(wrap(context() as never, observable([], new Error('boom')) as never, fake))).rejects.toThrow('boom');
  });

  it('fails results and logs the message while a file has a mistake', async () => {
    mistakes.set(__filename, 're-runes: broken');
    const c = context();
    const out = (await all(wrap(c as never, results, fake))) as { success: boolean; error: string }[];
    expect(out.map((r) => r.success)).toEqual([false, false]);
    expect(out[0]!.error).toBe('re-runes: broken');
    expect(c.logger.error).toHaveBeenCalledWith('re-runes: broken');
    mistakes.clear();
  });

  // Nothing reads a deleted file again, so its mistake would fail every build until a restart.
  it('forgets the mistake of a file that was deleted', async () => {
    mistakes.clear();
    mistakes.set(join(root, 'gone.ts'), 're-runes: broken');
    expect(await all(wrap(context() as never, results, fake))).toEqual([{ success: true }, { success: true }]);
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

  it('changes the webpack builders, and the dev server of the kind of build that it serves', () => {
    const t = tree({
      projects: {
        webpack: {
          architect: {
            build: { builder: '@angular-devkit/build-angular:browser' },
            serve: { builder: '@angular-devkit/build-angular:dev-server' },
            test: { builder: '@angular-devkit/build-angular:karma' },
          },
        },
        esbuild: {
          architect: {
            build: { builder: '@angular-devkit/build-angular:application' },
            serve: { builder: '@angular-devkit/build-angular:dev-server' },
          },
        },
      },
    });
    ngAdd()(t);
    expect(t.content.projects.webpack.architect).toEqual({
      build: { builder: '@re-runes/angular:browser' },
      serve: { builder: '@re-runes/angular:webpack-dev-server' },
      test: { builder: '@re-runes/angular:webpack-karma' },
    });
    expect(t.content.projects.esbuild.architect).toEqual({
      build: { builder: '@re-runes/angular:application' },
      serve: { builder: '@re-runes/angular:dev-server' },
    });
  });

  it('changes nothing and says nothing when it has run before', () => {
    const app = { projects: { app: { architect: { build: { builder: '@re-runes/angular:application' } } } } };
    const t = tree(app);
    ngAdd()(t);
    expect(t.content).toEqual(app);
  });

  it('gives the dev server the webpack builder when the browser build was migrated before', () => {
    const t = tree({
      projects: {
        app: {
          architect: {
            build: { builder: '@re-runes/angular:browser' },
            serve: { builder: '@angular-devkit/build-angular:dev-server' },
          },
        },
      },
    });
    ngAdd()(t);
    expect(t.content.projects.app.architect.serve).toEqual({ builder: '@re-runes/angular:webpack-dev-server' });
  });

  it('reads an angular.json that starts with a byte order mark', () => {
    let content = '\uFEFF' + JSON.stringify({ projects: { app: { architect: { build: { builder: '@angular/build:application' } } } } });
    ngAdd()({ exists: () => true, read: () => Buffer.from(content), overwrite: (_: string, text: string) => void (content = text) });
    expect(JSON.parse(content).projects.app.architect.build.builder).toBe('@re-runes/angular:application');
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
      // The schemas of @angular/build are copied when this package is built; those of the webpack builders are in `schemas/`.
      expect(schemas.includes(`'${name}'`) || existsSync(join(root, 'schemas', `${name}.schema.json`)), name).toBe(true);
      expect(tsup, name).toContain(`'builders/${name}'`);
    }
    expect(Object.keys(builders).sort()).toEqual(['application', 'browser', 'dev-server', 'karma', 'unit-test', 'webpack-dev-server', 'webpack-karma']);
  });
});
