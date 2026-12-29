// How `proxy()` copies what it is given: the common property is written, and what a write would change is defined.
import { expect, test } from 'vitest';
import { graphEffect } from '../src/index';
import { proxy } from '../src/proxy';

test('keys that a prototype has are own keys of the copy, and change nothing else', () => {
  const source = JSON.parse('{"__proto__": {"admin": true}, "toString": "text", "constructor": 1}') as Record<string, unknown>;
  const state = proxy(source);
  expect(Object.keys(state)).toEqual(['__proto__', 'toString', 'constructor']);
  expect(Object.getPrototypeOf(state)).toBe(Object.prototype);
  expect([state.admin, state.toString, state.constructor]).toEqual([undefined, 'text', 1]);
  expect(Object.getOwnPropertyDescriptor(state, '__proto__')!.value).toEqual({ admin: true });
});

test('a getter, a hidden key, a symbol, a frozen object and a hole are copied as they are', () => {
  let runs = 0;
  const mark = Symbol('mark');
  const source = Object.defineProperties({ a: 1, [mark]: 2 } as Record<PropertyKey, unknown>, {
    now: { get: () => ++runs, enumerable: true, configurable: true },
    hidden: { value: { deep: 1 }, enumerable: false },
  });
  const state = proxy(source);
  expect(runs).toBe(0);
  expect([state.now, state.now, state[mark]]).toEqual([1, 2, 2]);
  expect(Object.keys(state)).toEqual(['a', 'now']);
  (state.hidden as { deep: number }).deep = 2;
  expect([(state.hidden as { deep: number }).deep, (source.hidden as { deep: number }).deep]).toEqual([2, 1]);

  const frozen = proxy(Object.freeze({ n: 1, list: Object.freeze([1, , 3]) }) as unknown as { n: number; list: number[] });
  expect([1 in frozen.list, frozen.list.length]).toEqual([false, 3]);
  frozen.n++;
  frozen.list.push(4);
  expect([frozen.n, frozen.list.length]).toEqual([2, 4]);
});

test('state inside what is given stays that state, and tells the new owner', () => {
  const inner = proxy({ n: 1 });
  const outer = proxy({ first: inner, second: inner });
  expect(outer.first).toBe(inner);
  const seen: string[] = [];
  const stop = graphEffect(() => void seen.push(JSON.stringify(outer)));
  inner.n = 2;
  expect(seen.at(-1)).toBe('{"first":{"n":2},"second":{"n":2}}');
  stop();
});

test('keys that change before and after they are first followed', () => {
  const state = proxy<Record<string, number>>({ a: 1 });
  state.b = 2;
  const seen: string[][] = [];
  const stop = graphEffect(() => void seen.push(Object.keys(state)));
  state.c = 3;
  delete state.a;
  state.b = 5;
  expect(seen).toEqual([['a', 'b'], ['a', 'b', 'c'], ['b', 'c']]);
  stop();
});
