// What the review found about values that are copied or kept.
import { afterEach, expect, test } from 'vitest';
import { computed } from '../src/core/graph';
import { setRenderCheck } from '../src/core/proxy';
import { ReactiveDate, ReactiveMap, ReactiveSet } from '../src/reactivity';
import { useModuleRune, type RuneScope } from '../src/react/runes';

afterEach(() => setRenderCheck(() => false));

test('a library can copy a ReactiveDate while rendering, into a plain Date', () => {
  const date = new ReactiveDate(5);
  setRenderCheck(() => true);
  // As date-fns and lodash do it.
  const copy = new (date.constructor as DateConstructor)(+date);
  expect(Object.getPrototypeOf(copy)).toBe(Date.prototype);
  expect(copy.getTime()).toBe(5);
  expect(() => new ReactiveDate(0)).toThrow('new ReactiveDate() creates state');
});

test.each([
  ['ReactiveSet', () => new ReactiveSet<object>(), (c: any, k: object) => c.add(k)],
  ['ReactiveMap', () => new ReactiveMap<object, number>(), (c: any, k: object) => c.set(k, 1)],
])('a %s lets go of a key that was read and then deleted', async (_, make, put) => {
  const collection = make();
  const gone = ['delete', 'clear'].map((remove) => {
    const key = {};
    put(collection, key);
    // Read by something that follows it, which then goes away.
    expect(computed(() => collection.has(key)).get()).toBe(true);
    if (remove === 'delete') collection.delete(key);
    else collection.clear();
    return new WeakRef(key);
  });
  await new Promise((done) => setTimeout(done));
  globalThis.gc!();
  expect(gone.map((ref) => ref.deref())).toEqual([undefined, undefined]);
});

test('the handles kept for primitive module values are limited in number', () => {
  const scope: RuneScope = { seen: new Map() };
  const first = useModuleRune(scope, 'first');
  expect(useModuleRune(scope, 'first')).toBe(first);
  // A binding that keeps taking new values, as a counter or a clock does.
  for (let i = 0; i < 5000; i++) useModuleRune(scope, i);
  expect(useModuleRune(scope, 'first')).not.toBe(first);
});
