// Where $inspect may be, and what it becomes.
import { describe, expect, test } from 'vitest';
import { transform } from '../../src/transform';

const HEAD = "import { $effect, $inspect, $state } from '@re-runes/react';\n";
const compile = (code: string, file = 'a.tsx') => transform(HEAD + code, file)!.code;

describe('$inspect', () => {
  test('in a component is a hook, with the values that restart it', () => {
    const out = compile('export function C({ a }) { let b = $state(0); $inspect(a, b); }');
    expect(out).toContain('useInspectRune(() => [a, b.get()], [a]);');
    expect(out).not.toContain('$inspect');
  });

  test('takes a function through .with', () => {
    const out = compile('export function C({ a }) { $inspect(a).with(console.trace); }');
    expect(out).toContain('useInspectRune(() => [a], [a], console.trace);');
  });

  test('outside a component is a plain call', () => {
    const out = compile('export const s = $state({});\n$inspect(s).with(f);', 'a.rune.ts');
    expect(out).toContain('$$inspect(() => [s], f);');
  });

  test('inside an effect is a plain call too', () => {
    const out = compile('export function C({ a }) { $effect(() => { $inspect(a); }); }');
    expect(out).toContain('$$inspect(() => [a]);');
  });

  test('alone is enough to make a component one with runes', () => {
    expect(compile('export function C(props) { $inspect(props.a); return null; }')).toContain(
      'withRunes',
    );
  });

  test.each([
    ['without a value', 'export function C() { $inspect(); }', 'needs at least one value'],
    ['used as a value', 'export function C() { const x = $inspect(1); }', 'write it as a statement'],
    ['with another method', 'export function C() { $inspect(1).then(f); }', 'there is only .with'],
    ['.with without a function', 'export function C() { $inspect(1).with(); }', '.with needs a function'],
    ['$inspect.trace', 'export function C() { $inspect.trace(); }', '$inspect.trace is not supported yet'],
    ['an unknown form', 'export function C() { $inspect.log(1); }', 'unknown rune $inspect.log'],
    ['not called', 'export const x = $inspect;', 'can only be called'],
    ['in a condition', 'export function C({ a }) { if (a) $inspect(a); }', 'top level of the component'],
    ['in a handler', 'export function C({ a }) { return <b onClick={() => { $inspect(a); }} />; }', 'must be at the top level'],
    ['at module level of a plain file', '$inspect(1);', 'must be in a *.rune file'],
    ['above what it uses', 'export function C() { $inspect(a); const a = f(); }', 'move the $inspect below a'],
  ])('is refused %s', (_, code, message) => {
    expect(() => compile(code)).toThrow(message);
  });
});
