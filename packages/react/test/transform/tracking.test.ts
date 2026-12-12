// $effect.tracking(): a plain call, wherever it is.
import { describe, expect, test } from 'vitest';
import { computed, graphEffect as effect, untrack } from '@re-runes/core';
import { isTracking } from '../../src/internal';
import { transform } from '../../src/transform';

const compile = (code: string, file = 'a.tsx') =>
  transform("import { $effect } from '@re-runes/react';\n" + code, file)!.code;

describe('$effect.tracking', () => {
  test.each([
    ['in a component', 'export function C() { return <p>{String($effect.tracking())}</p>; }', 'a.tsx'],
    ['in a function of any file', 'export const f = () => $effect.tracking();', 'a.ts'],
    ['at module level', 'export const now = $effect.tracking();', 'a.ts'],
  ])('%s becomes a call', (_, code, file) => {
    const out = compile(code, file);
    expect(out).toContain('$$isTracking()');
    expect(out).not.toContain('$effect');
  });

  test.each([
    ['with an argument', 'export const f = () => $effect.tracking(1);', 'takes nothing'],
    ['not called', 'export const f = $effect.tracking;', 'can only be called'],
  ])('is refused %s', (_, code, message) => {
    expect(() => compile(code, 'a.ts')).toThrow(message);
  });

  test('is true where state that is read is followed', () => {
    const seen: boolean[] = [isTracking()];
    effect(() => {
      seen.push(isTracking());
      seen.push(untrack(isTracking));
    })();
    seen.push(computed(isTracking).get());
    expect(seen).toEqual([false, true, false, true]);
  });
});
