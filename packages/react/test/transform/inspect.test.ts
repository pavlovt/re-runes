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
    ['$inspect.trace outside a function', '$inspect.trace();', 'first statement of a function', 'a.rune.ts'],
    ['$inspect.trace after another statement', 'export function C() { $effect(() => { f(); $inspect.trace(); }); }', 'first statement of a function'],
    ['$inspect.trace used as a value', 'export function C() { $effect(() => { const t = $inspect.trace(); }); }', 'first statement of a function'],
    ['$inspect.trace with two labels', 'export function C() { $effect(() => { $inspect.trace("a", "b"); }); }', 'takes one label'],
    ['an unknown form', 'export function C() { $inspect.log(1); }', 'unknown rune $inspect.log'],
    ['not called', 'export const x = $inspect;', 'can only be called'],
    ['in a condition', 'export function C({ a }) { if (a) $inspect(a); }', 'top level of the component'],
    ['in a handler', 'export function C({ a }) { return <b onClick={() => { $inspect(a); }} />; }', 'must be at the top level'],
    ['at module level of a plain file', '$inspect(1);', 'must be in a *.rune file'],
    ['above what it uses', 'export function C() { $inspect(a); const a = f(); }', 'move the $inspect below a'],
  ])('is refused %s', (_, code, message, file?: string) => {
    expect(() => compile(code, file)).toThrow(message);
  });
});

describe('$inspect.trace', () => {
  test('in an effect is given the rune and line as its label', () => {
    const out = compile(`export function C({ a }) {
  $effect(() => {
    $inspect.trace();
    f(a);
  });
}`);
    expect(out).toContain('$$trace("$effect at line 4");');
    expect(out).not.toContain('$inspect');
  });

  test('keeps a label it is given', () => {
    const out = compile(`const s = $state({ n: 1 });
export const d = $derived.by(() => {
  $inspect.trace("total");
  return s.n;
});`, 'a.rune.ts');
    expect(out).toContain('$$trace("total");');
  });

  test('in a named function is labelled with its name', () => {
    const out = compile(`export function total() {
  $inspect.trace();
  return 1;
}`, 'a.rune.ts');
    expect(out).toContain('$$trace("total at line 3");');
  });
});
