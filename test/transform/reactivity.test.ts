// What an import from @re-runes/react/reactivity means to the transform.
import { describe, expect, test } from 'vitest';
import { transform } from '../../src/transform';

const HEAD = "import { ReactiveSet } from '@re-runes/react/reactivity';\n";
const compile = (code: string, file: string) => transform(HEAD + code, file)?.code;

describe('@re-runes/react/reactivity', () => {
  test.each([
    ['at module level', 'export const ids = new ReactiveSet();'],
    ['in a function', 'export const make = () => new ReactiveSet();'],
    ['in a class', 'export class Store { ids = new ReactiveSet(); }'],
  ])('one made %s has to be in a rune file', (_, code) => {
    expect(() => compile(code, 'store.ts')).toThrow('must be in a *.rune file: rename store.ts');
    expect(() => compile(code, 'store.rune.ts')).not.toThrow();
  });

  test('a component may make one in a callback', () => {
    const code = 'export function C() { return <b onClick={() => new ReactiveSet()} />; }';
    expect(() => compile(code, 'a.tsx')).not.toThrow();
  });

  test('a component that makes one while rendering is given a scope, to be told', () => {
    const code = 'export function C() { const ids = new ReactiveSet(); return ids.size; }';
    expect(compile(code, 'a.tsx')).toContain('useRuneScope()');
  });

  test('a component reads a shared one through a hook', () => {
    const code = 'const ids = new ReactiveSet();\nexport function C() { return ids.size; }';
    expect(compile(code, 'a.rune.tsx')).toContain('useModuleRune($$scope, ids, ["size"])');
  });

  test('the classes themselves are not read through hooks', () => {
    const code = 'export function C({ a }) { return a instanceof ReactiveSet; }';
    expect(compile(code, 'a.tsx')).toBeUndefined();
  });
});
