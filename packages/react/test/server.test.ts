// What Server Components get in place of the hooks.
import { expect, test } from 'vitest';
import * as index from '../src/index';
import * as indexServer from '../src/index.server';
import * as client from '../src/internal';
import * as server from '../src/internal.server';

test('has everything that generated code can import', () => {
  expect(Object.keys(server).sort()).toEqual(Object.keys(client).sort());
});

test('local state is a plain variable', () => {
  const scope = server.useRuneScope();
  const count = server.useStateRune(scope, 1);
  expect(count.set(count.get() + 1)).toBe(2);
  const double = server.useDerivedRune(scope, () => count.get() * 2);
  expect(double.get()).toBe(4);
  expect(server.useRawRune(scope, 'a').get()).toBe('a');
});

test('a lazy initial value is computed', () => {
  const scope = server.useRuneScope();
  expect(server.useStateRune(scope, server.lazy(() => [1])).get()).toEqual([1]);
  expect(server.useRawRune(scope, server.lazy(() => 'a')).get()).toBe('a');
});

test('class fields work as in the browser', () => {
  class Counter {
    count = server.field(this, 'count', 1);
    double = server.derivedField(this, 'double', () => this.count.get() * 2);
    big = server.rawField(this, 'big', [1]);
  }
  const counter = new Counter();
  counter.count.set(3);
  expect(counter.double.get()).toBe(6);
  expect(counter.big.get()).toEqual([1]);
});

test('the public entry has the same names as the one for the browser', () => {
  expect(Object.keys(indexServer).sort()).toEqual(Object.keys(index).sort());
  expect(indexServer.useFactory(() => 'made')).toBe('made');
  expect(() => indexServer.$state(1)).toThrow('ran without being compiled');
});

test('$derived is computed once, when first read', () => {
  let runs = 0;
  const double = server.useDerivedRune(server.useRuneScope(), () => ++runs);
  expect(runs).toBe(0);
  expect([double.get(), double.get(), runs]).toEqual([1, 1, 1]);
});

test('module state is read as it is', () => {
  const scope = server.useRuneScope();
  const count = server.state(1);
  const double = server.computed(() => count.get() * 2);
  const cart = server.proxy({ n: 3 });

  expect(server.useModuleRune(scope, count).get()).toBe(1);
  expect(server.useModuleRune(scope, double).get()).toBe(2);
  expect(server.useModuleRune(scope, cart).get()).toBe(cart);

  server.useModuleRune(scope, count).set(5);
  expect(double.get()).toBe(10);
});

test('components are not wrapped and factories may run', () => {
  const component = () => null;
  expect(server.withRunes(component)).toBe(component);
  expect(() => server.assertNotRendering('create')).not.toThrow();
});

test('effects do nothing', () => {
  const never = () => {
    throw new Error('ran on the server');
  };
  server.useEffectRune(never, []);
  server.usePreEffectRune(never, []);
  server.effect(never);
  expect(server.effectRoot(never)).toBeTypeOf('function');
  expect(server.effectRoot(never)()).toBeUndefined();
});
