// Inputs that once gave wrong output.
import { parse } from '@babel/parser';
import { expect, test } from 'vitest';
import { transform } from '../../src/transform';

const RUNES = `import { $state } from '@re-runes/react';\n`;

function rewrite(code: string, filename = 'a.tsx'): string {
  const out = transform(code, filename)!.code;
  // It has to be code that can be read again.
  parse(out, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  return out;
}

test.each([
  ['(n as number) = 2', 'n.set(2)'],
  ['(n as any)++', '$$update(n, 1)'],
  ['n! += 1', 'n.set(n.get() + 1)'],
  ['(n satisfies number) = 3', 'n.set(3)'],
  ['[(n as number)] = [1]', null],
])('a write through a type wrapper: %s', (write, expected) => {
  const code = `${RUNES}export function A() { let n = $state(0); return <p onClick={() => ${write}}>{n}</p>; }`;
  if (expected) expect(rewrite(code)).toContain(expected);
  else expect(() => transform(code, 'a.tsx')).toThrow('assign to n on its own');
});

test('state assigned through a type wrapper cannot be exported either', () => {
  const code = `${RUNES}export let n = $state(0);\nexport function inc() { n! += 1; }`;
  expect(() => transform(code, 's.rune.ts')).toThrow('n is assigned to, so it cannot be exported');
});

test.each([
  ['a const', 'export const Tree = function Node({ kids }) {', '}'],
  ['forwardRef', "import { forwardRef } from 'react';\nexport const Tree = forwardRef(function Node({ kids }, ref) {", '});'],
])('a named function expression keeps working under its own name: %s', (_, start, end) => {
  const out = rewrite(
    `${RUNES}${start} const n = $state(0); return <ul>{kids.map((k) => <Node kids={k} />)}{Node.displayName}{n}</ul>; ${end}`,
  );
  expect(out).not.toMatch(/\bNode\b/);
  expect(out).toContain('<Tree kids={k} />');
  expect(out).toContain('Tree.displayName');
});

test('an imported hook used as a value is left alone', () => {
  const out = rewrite(
    `import { cart } from './cart.rune';\nimport { useStore } from './store';\n` +
      `export function A() { const n = useStore((s) => s.n); return <p onClick={() => useStore.getState().reset()}>{n}{cart.n}</p>; }`,
  );
  expect(out).toContain('useStore.getState()');
  expect(out).not.toContain('useModuleRune($$scope, useStore)');
});

test('wrappers of function declarations come before any other code', () => {
  const out = rewrite(
    `import { cart } from './cart.rune';\nexport const routes = [Home];\nimport x from 'x';\n` +
      `function Home() { return <p>{cart.n}{x}</p>; }`,
  );
  expect(out.indexOf('const Home =')).toBeGreaterThanOrEqual(0);
  expect(out.indexOf('const Home =')).toBeLessThan(out.indexOf('const routes'));
});

test('output that is transformed again is left alone', () => {
  const once = rewrite(`import { cart } from './cart.rune';\nexport const A = () => <p>{cart.n}</p>;`);
  expect(transform(once, 'a.tsx')).toBeNull();
});

test('JavaScript is not read as TypeScript', () => {
  const out = transform(
    `${RUNES}let n = $state(1);\nexport const f = (a, c) => [a < n, c > (a)];\nexport const g = () => n++;`,
    'a.rune.js',
  )!.code;
  expect(out).toContain('a < n.get(), c > a');
});

test.each([
  ['in useMemo', 'const c = useMemo(() => createCounter(), []);'],
  ['in a handler only', 'const c = () => createCounter();'],
])('a component that calls a rune file import %s gets a render scope', (_, line) => {
  const out = rewrite(
    `import { useMemo } from 'react';\nimport { createCounter } from './counter.rune';\n` +
      `export function A() { ${line} return <p>{String(c)}</p>; }`,
  );
  expect(out).toContain('useRuneScope()');
});
