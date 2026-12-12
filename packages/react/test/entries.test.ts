import { expect, test } from 'vitest';
import { $derived, $state, untrack } from '../src/index';

test('every public entry can be imported', async () => {
  for (const entry of ['index', 'internal', 'reactivity', 'window', 'query', 'devtools', 'next', 'next-navigation', 'vite', 'rollup', 'esbuild', 'webpack', 'rspack', 'eslint']) {
    await expect(import(`../src/${entry}.ts`)).resolves.toBeDefined();
  }
});

test('a rune that was not compiled says how to fix it', () => {
  expect(() => $state(1)).toThrow(/\$state ran without being compiled.*withReRunes.*@re-runes\/react\/vite/);
  expect(() => $state.raw(1)).toThrow('$state.raw ran without being compiled');
  expect(() => $derived.by(() => 1)).toThrow('$derived.by ran without being compiled');
});

test('$state.snapshot works as it is', () => {
  const value = { a: [1] };
  const copy = $state.snapshot(value);
  expect(copy).toEqual(value);
  expect(copy.a).not.toBe(value.a);
});

test('untrack reads without being tracked', () => {
  expect(untrack(() => 1)).toBe(1);
});
