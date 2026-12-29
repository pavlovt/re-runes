// Assigning a $derived, in the graph and in the transform.
import { describe, expect, test } from 'vitest';
import { computed, graphEffect as effect, signal } from '@re-runes/core';
import { transform } from '../../src/transform';

const compile = (code: string, file = 'a.tsx') =>
  transform("import { $derived, $state } from '@re-runes/react';\n" + code, file)!.code;

describe('an assigned computed', () => {
  test('keeps the value until a dependency changes, watched or not', () => {
    const a = signal(1);
    const b = computed(() => a.get() * 2);
    b.set(10);
    expect(b.get()).toBe(10);
    a.set(2);
    expect(b.get()).toBe(4);

    const seen: number[] = [];
    const stop = effect(() => void seen.push(b.get()));
    b.set(20);
    a.set(3);
    expect(seen).toEqual([4, 20, 6]);
    stop();
  });

  test('can be assigned before it was ever read', () => {
    const a = signal(1);
    const b = computed(() => a.get());
    b.set(5);
    expect(b.get()).toBe(5);
  });

  test('stands when a dependency is recomputed to the same value', () => {
    const a = signal(1);
    const odd = computed(() => a.get() % 2);
    const b = computed(() => odd.get() * 10);
    b.set(7);
    a.set(3);
    expect(b.get()).toBe(7);
  });

  test('replaces a failure', () => {
    const b = computed<number>(() => {
      throw new Error('no');
    });
    b.set(1);
    expect(b.get()).toBe(1);
  });
});

describe('the transform', () => {
  test('gives an assigned derived of a component the values that reset it', () => {
    const out = compile(
      'export function C({ a }) { let b = $state(0); let d = $derived(a + b); return <i onClick={() => (d = 1)} />; }',
    );
    expect(out).toContain('useWritableDerivedRune($$scope, a => a + b.get(), [[a]], [a]);');
    expect(out).toContain('d.set(1)');
  });

  const init = (derived: string, before = '') =>
    /useWritableDerivedRune\(\$\$scope, (.*)\);\n/.exec(
      compile(`export function C({ a, b }) { ${before} let d = ${derived}; return <i onClick={() => (d = 1)} />; }`),
    )![1];

  test('names what leads to a value, and takes the variables as parameters', () => {
    expect(init('$derived(a.b.c + a.d + f(b))')).toBe(
      '(a, b) => a.b.c + a.d + f(b), [[a, a?.b, a?.b?.c], [a, a?.d], [b]], [a, b]',
    );
    expect(init('$derived.by(() => a.b)')).toBe('a => a.b, [[a, a?.b]], [a]');
    expect(init('$derived(1)')).toBe('() => 1, []');
  });

  test('gives apart what it uses through a function or another $derived, or in a variable that is written', () => {
    expect(init('$derived(g() + a.c)', 'const g = () => a.b;')).toBe(
      '() => g() + a.c, [], [], [[a, a?.b], [a, a?.c]]',
    );
    expect(init('$derived(e + b)', 'const e = $derived(a);')).toBe('b => e.get() + b, [[b]], [b], [[a]]');
    expect(init('$derived.by(g)', 'const g = () => a.b;')).toBe('g, [], [], [[a, a?.b]]');
    expect(init('$derived(c)', 'let c = a; if (b) c = b;')).toBe('() => c, [], [], [[$$fresh(c)]]');
  });

  test('gives one that is not assigned what it uses, so that it is kept between renders', () => {
    const out = compile('export function C({ a }) { const d = $derived(a); return d; }');
    expect(out).toContain('useDerivedRune($$scope, () => a, [a]);');
  });

  test('leaves one that is not assigned and uses a later value without inputs', () => {
    const code = 'export function C() { const d = $derived(a); const a = f(); return <p>{d}</p>; }';
    expect(compile(code)).toContain('useDerivedRune($$scope, () => a);');
  });

  test('has one declared above what it uses moved', () => {
    const code = 'export function C() { let d = $derived(a); const a = f(); d = 1; return d; }';
    expect(() => compile(code)).toThrow('move the $derived below a');
  });

  test('writes a derived of a module', () => {
    const out = compile('let d = $derived(1);\nexport const set = () => { d = 2; };', 'a.rune.ts');
    expect(out).toContain('d.set(2)');
  });

  test('gives a derived field a setter', () => {
    const out = compile('export class A { d = $derived(1); }', 'a.rune.ts');
    expect(out).toContain('set d(value)');
  });
});
