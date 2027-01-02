// Rune files as Node.js itself loads them, with `@re-runes/react/node` and no bundler: real programs of a real app.
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { assertBuilt } from './built';

const here = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const { registerHooks } = createRequire(import.meta.url)('node:module') as { registerHooks?: unknown };
let app = '';

const FILES: Record<string, string> = {
  'package.json': '{ "type": "module" }',
  'cart.rune.ts': `import { $derived, $state } from '@re-runes/react';
interface Item { name: string; price: number }
export const cart = $state({ items: [] as Item[] });
const total = $derived(cart.items.reduce((sum, item) => sum + item.price, 0));
export const getTotal = () => total;
export function add(item: Item) {
  cart.items.push(item);
}
export function fail(): never {
  throw new Error('on line 11');
}
`,
  // State that goes through a file with no runes of its own, to a component.
  'barrel.ts': `export * from './cart.rune.ts';\nexport const TITLE = 'Cart';\n`,
  'view.js': `import { createElement } from 'react';
import { cart, TITLE } from './barrel.ts';
export function View() {
  return createElement('p', null, TITLE, ' ', cart.items.length);
}
`,
  'plain.cjs': `const { join } = require('node:path');\nif (!join) return;\nmodule.exports = { name: 'import' };\n`,
  'main.ts': `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import plain from './plain.cjs';
import { add, cart, fail, getTotal } from './cart.rune.ts';
import { View } from './view.js';
add({ name: 'mug', price: 4 });
add({ name: 'hat', price: 5 });
console.log(cart.items.length, getTotal(), plain.name, renderToString(createElement(View)));
console.log(!String(View).startsWith('function View'));
try { fail(); } catch (error) { console.log((error as Error).stack!.split('\\n')[1]!.match(/cart\\.rune\\.ts:\\d+/)![0]); }
`,
  // A package that a project installed is as it was published.
  'node_modules/other/package.json': '{ "name": "other", "type": "module", "exports": "./index.js" }',
  'node_modules/other/index.js': `import { $state } from '@re-runes/react';\nexport const type = typeof $state;\n`,
  'installed.js': `import { type } from 'other';\nconsole.log(type);\n`,
  // One of the workspace, which npm links.
  'packages/linked/package.json': '{ "name": "linked", "type": "module", "exports": "./index.rune.js" }',
  'packages/linked/index.rune.js': `import { $state } from '@re-runes/react';\nexport const state = $state({ n: 1 });\n`,
  'linked.js': `import { state } from 'linked';\nconsole.log(state.n);\n`,
  'broken.rune.js': `import { $state } from '@re-runes/react';\nexport const f = () => {\n  if (f) $state(1);\n};\n`,
  'cart.test.ts': `import { test } from 'node:test';
import assert from 'node:assert';
import { add, cart } from './cart.rune.ts';
test('adds', () => {
  add({ name: 'mug', price: 4 });
  assert.equal(cart.items.length, 1);
});
`,
};

beforeAll(() => {
  assertBuilt();
  app = mkdtempSync(here('./tmp-node-'));
  for (const [name, code] of Object.entries(FILES)) {
    mkdirSync(dirname(join(app, name)), { recursive: true });
    writeFileSync(join(app, name), code);
  }
  symlinkSync(join(app, 'packages/linked'), join(app, 'node_modules/linked'), 'junction');
});

afterAll(() => rmSync(app, { recursive: true, force: true }));

/** Runs Node in the app, which is in the workspace so that it finds the packages there. */
function node(...args: string[]): Promise<{ failed: boolean; out: string; err: string }> {
  return new Promise((done) =>
    execFile(
      process.execPath,
      args,
      { cwd: app, env: { ...process.env, NODE_OPTIONS: '', NODE_ENV: 'test' } },
      (error, out, err) => done({ failed: !!error, out, err }),
    ),
  );
}

const ON = ['--import', '@re-runes/react/node'];

test.runIf(registerHooks)('a program: types, a file that passes state on, a component, CommonJS, and the lines of errors', async () => {
  const expected = ['2 9 import <p>Cart<!-- --> <!-- -->2</p>', 'true', 'cart.rune.ts:10', ''];
  const runs = await Promise.all([
    node(...ON, 'main.ts'),
    node(...ON, '--enable-source-maps', 'main.ts'),
    node('--require', '@re-runes/react/node', 'main.ts'),
    node('--require', '@re-runes/react/node', ...ON, 'main.ts'),
  ]);
  for (const { out, err } of runs) {
    expect(err).toBe('');
    expect(out.split('\n')).toEqual(expected);
  }
});

test.runIf(registerHooks)('node --test, an installed package left alone, and the error of a rune that is misplaced', async () => {
  const [tests, installed, broken] = await Promise.all([
    node(...ON, '--test', '--test-reporter=tap', 'cart.test.ts'),
    node(...ON, 'installed.js'),
    node(...ON, 'broken.rune.js'),
  ]);
  expect(tests.out).toMatch(/# pass 1\b/);
  expect(tests.failed).toBe(false);
  expect(installed).toEqual({ failed: false, out: 'function\n', err: '' });
  expect(broken.failed).toBe(true);
  expect(broken.err).toMatch(/re-runes: [^]*broken\.rune\.js/);
});

test.runIf(registerHooks)('a package of the workspace is compiled, also where Node keeps the path of its link', async () => {
  const runs = await Promise.all([node(...ON, 'linked.js'), node(...ON, '--preserve-symlinks', 'linked.js')]);
  expect(runs).toEqual(runs.map(() => ({ failed: false, out: '1\n', err: '' })));
});

test.runIf(!registerHooks)('an older Node is told what it needs', async () => {
  expect((await node(...ON, 'main.ts')).err).toContain('needs Node.js 22.15');
});
