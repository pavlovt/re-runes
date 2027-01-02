// A barrel's import that a new file answers: every component that reaches state through it is compiled again. webpack
// watches what a file looked for, for that file alone.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import reRunes from '../../src/webpack';

const webpack = createRequire(import.meta.url)('webpack');

test('all components of a barrel follow state that comes to it later', { timeout: 30_000 }, async () => {
  const app = mkdtempSync(fileURLToPath(new URL('../../tmp-webpack-', import.meta.url)));
  const write = (name: string, code: string) => writeFileSync(join(app, name), code);
  mkdirSync(join(app, 'later'));
  write('package.json', '{}');
  write('later/index.js', 'export const cart = { n: 0 };');
  write('store.rune.js', "import { $state } from '@re-runes/react';\nexport const cart = $state({ n: 0 });");
  write('barrel.js', "export * from './later';");
  for (const name of ['a', 'b', 'c']) write(`${name}.js`, `import { cart } from './barrel';\nexport function View_${name}() { return cart.n; }`);
  write('main.js', "export * from './a'; export * from './b'; export * from './c';");
  const external = ({ request }: { request: string }, done: (error: null, result?: string) => void) =>
    /^(@re-runes|react)/.test(request) ? done(null, `var {}`) : done(null);
  const compiler = webpack({
    context: app,
    entry: './main.js',
    mode: 'development',
    devtool: false,
    output: { path: join(app, 'out') },
    externals: [external],
    plugins: [(reRunes as any).default?.() ?? (reRunes as any)()],
  });
  const builds: number[] = [];
  const watching = compiler.watch({ aggregateTimeout: 50 }, (error: Error | null, stats: any) => {
    if (error) throw error;
    const components = [...stats.compilation.modules].filter((one: any) => /[\\/][abc]\.js$/.test(one.resource ?? ''));
    builds.push(components.filter((one: any) => String(one.originalSource()?.source()).includes('@re-runes/react/internal')).length);
  });
  try {
    await expect.poll(() => builds, { timeout: 10_000 }).toEqual([0]);
    write('later.js', "export * from './store.rune';");
    await expect.poll(() => builds.at(-1), { timeout: 5_000 }).toBe(3);
  } finally {
    await new Promise((done) => watching.close(done));
    rmSync(app, { recursive: true, force: true });
  }
});
