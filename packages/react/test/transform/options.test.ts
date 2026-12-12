// What the bundler plugin needs from the transform.
import { describe, expect, test } from 'vitest';
import { RuneError, transform } from '../../src/transform';

describe('Next.js route handlers', () => {
  test.each(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'])('%s is not a component', (name) => {
    const code = `import { cart } from './cart.rune';\nexport function ${name}() { return Response.json(cart.items); }`;
    expect(transform(code, 'route.ts')).toBeNull();
  });
});

describe('a file the plugin found to reach shared state', () => {
  const code = `import { cart } from './stores';\nexport function A() { return <p>{cart.n}</p>; }`;

  test('is left alone without the mark', () => {
    expect(transform(code, 'A.tsx')).toBeNull();
  });

  test('is rewritten with it', () => {
    expect(transform(code, 'A.tsx', { marked: true })!.code).toContain('useModuleRune($$scope, cart, ["n"])');
  });

  test('stays null when there is nothing to rewrite', () => {
    expect(transform('export const a = 1;', 'a.ts', { marked: true })).toBeNull();
  });
});

test('retainLines keeps statements on their lines', () => {
  const code = [
    "import { $state } from '@re-runes/react';",
    '',
    'export function A({ fail }) {',
    '  let count = $state(0);',
    '',
    '  if (fail) {',
    "    throw new Error('here');",
    '  }',
    '  return <p>{count}</p>;',
    '}',
  ].join('\n');
  const out = transform(code, 'A.tsx', { retainLines: true })!.code.split('\n');
  expect(out[3]).toContain('useStateRune');
  expect(out[6]).toContain("throw new Error('here')");
});

describe('a .tsx or .jsx file that re-exports from a rune file', () => {
  test.each([
    ["export { cart } from './cart.rune';", 'index.tsx'],
    ["export * from './cart.rune';", 'index.jsx'],
    ["export * as store from './cart.rune.ts';", 'index.tsx'],
    ["import { cart } from './cart.rune';\nexport { cart };", 'index.tsx'],
    ["import { cart } from './cart.rune';\nexport default cart;", 'Cart.tsx'],
  ])('is refused: %s', (code, filename) => {
    expect(() => transform(code, filename)).toThrow(RuneError);
    expect(() => transform(code, filename)).toThrow('re-export it from a .ts or .js file');
  });

  test.each([
    ["export { cart } from './cart.rune';", 'index.ts'],
    ["export { cart } from './cart.rune';", 'all.rune.tsx'],
    ["export type { Cart } from './cart.rune';", 'index.tsx'],
    ["export { type Cart } from './cart.rune';", 'index.tsx'],
    ["import type { Cart } from './cart.rune';\nexport type { Cart };", 'index.tsx'],
  ])('is not: %s in %s', (code, filename) => {
    expect(() => transform(code, filename)).not.toThrow();
  });
});

test('a call into shared state gets a render check, whatever the path looks like', () => {
  const code = [
    "import { create, Todo } from './stores';",
    "import { format } from './format';",
    'export function A() { return <p>{create().n}</p>; }',
    'export function B() { return <p>{new Todo().n}</p>; }',
    'export function C() { return <p>{format(1)}</p>; }',
  ].join('\n');
  const options = { marked: true, shared: new Set(['./stores']) };
  const out = transform(code, 'A.tsx', options)!.code;
  expect(out).toContain('function A$()');
  expect(out).toContain('function B$()');
  expect(out).toContain('export function C()');
});

test('also through a helper of the file that uses an imported factory', () => {
  const code = [
    "import { create } from './store.rune';",
    'const make = () => create();',
    'export function A() { return <p>{make().n}</p>; }',
  ].join('\n');
  expect(transform(code, 'A.tsx')!.code).toContain('function A$()');
});
