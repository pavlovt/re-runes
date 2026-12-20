// What Server Components get in place of the hooks.
import { createElement, Suspense } from 'react';
import { renderToReadableStream, renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import { isHydrating, proxy, state } from '@re-runes/core';
import * as index from '../src/index';
import * as indexServer from '../src/index.server';
import * as client from '../src/internal';
import { serverRenderCheck } from '../src/react/request';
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

test('$derived drops its cache when local state in the same scope is written', () => {
  const scope = server.useRuneScope();
  const count = server.useStateRune(scope, 1);
  const tag = server.useRawRune(scope, 'a');
  let runs = 0;
  const summary = server.useDerivedRune(scope, () => {
    runs++;
    return `${count.get()}:${tag.get()}`;
  });

  expect(summary.get()).toBe('1:a');
  expect(summary.get()).toBe('1:a');
  expect(runs).toBe(1);

  count.set(2);
  expect(summary.get()).toBe('2:a');
  expect(runs).toBe(2);

  // Writing an equal value keeps the cached derived result.
  count.set(2);
  expect(summary.get()).toBe('2:a');
  expect(runs).toBe(2);

  tag.set('b');
  expect(summary.get()).toBe('2:b');
  expect(runs).toBe(3);

  // Writing local state in a different component scope does not invalidate this one.
  const other = server.useRuneScope();
  server.useStateRune(other, 0).set(1);
  expect(summary.get()).toBe('2:b');
  expect(runs).toBe(3);
});

test('$derived sees a deep write to state that is not local', () => {
  const scope = server.useRuneScope();
  const items = server.proxy([1]);
  const length = server.useDerivedRune(scope, () => items.length);
  const cart = server.proxy({ n: 2 });
  const double = server.useDerivedRune(scope, () => cart.n * 2);
  const plain = server.useStateRune(scope, [1]);
  const size = server.useDerivedRune(scope, () => plain.get().length);

  expect([length.get(), double.get(), size.get()]).toEqual([1, 4, 1]);
  items.push(2);
  cart.n = 5;
  plain.get().push(2);
  expect([length.get(), double.get(), size.get()]).toEqual([2, 10, 2]);
});

test('$derived reads a signal that was written between two reads', () => {
  const scope = server.useRuneScope();
  const count = server.state(1);
  const double = server.useDerivedRune(scope, () => count.get() * 2);
  expect(double.get()).toBe(2);
  count.set(5);
  expect(double.get()).toBe(10);
});

test('$effect.tracking() is false in a $derived on the server', () => {
  const scope = server.useRuneScope();
  const tracking = server.useDerivedRune(scope, () => server.isTracking());
  expect(tracking.get()).toBe(false);
});

test('writable $derived drops its cache when local state is written and invalidates dependents', () => {
  const scope = server.useRuneScope();
  const count = server.useStateRune(scope, 1);
  const doubled = server.useWritableDerivedRune(scope, () => count.get() * 2, []);
  const label = server.useDerivedRune(scope, () => `v=${doubled.get()}`);

  expect(label.get()).toBe('v=2');
  doubled.set(99);
  expect(doubled.get()).toBe(99);
  expect(label.get()).toBe('v=99');

  count.set(5);
  expect(doubled.get()).toBe(10);
  expect(label.get()).toBe('v=10');
});

test('writing a second writable $derived does not clobber the first', () => {
  const scope = server.useRuneScope();
  const a = server.useStateRune(scope, 1);
  const b = server.useStateRune(scope, 2);
  const d1 = server.useWritableDerivedRune(scope, () => a.get() * 10, []);
  const d2 = server.useWritableDerivedRune(scope, () => b.get() * 10, []);

  d1.set(99);
  d2.set(88);
  expect(d1.get()).toBe(99);
  expect(d2.get()).toBe(88);
});

test('writing an unrelated local $state does not clobber a writable $derived', () => {
  const scope = server.useRuneScope();
  const a = server.useStateRune(scope, 1);
  const b = server.useStateRune(scope, 2);
  const d1 = server.useWritableDerivedRune(scope, () => a.get() * 10, []);

  d1.set(99);
  b.set(20);
  expect(d1.get()).toBe(99);

  a.set(3);
  expect(d1.get()).toBe(30);
});

test('chained $derived values invalidate when the underlying $state changes', () => {
  const scope = server.useRuneScope();
  const a = server.useStateRune(scope, 1);
  const d1 = server.useDerivedRune(scope, () => a.get() * 2);
  const d2 = server.useDerivedRune(scope, () => d1.get() + 1);

  expect(d2.get()).toBe(3);
  a.set(5);
  expect(d2.get()).toBe(11);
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

test('P0 #2 (2d): SSR renderToString and renderToReadableStream on server never set isHydrating() and allow shared-state writes immediately after', async () => {
  const shared = proxy({ items: ['a'] });
  const count = state(0);
  let hydratingDuringRender: boolean | undefined;

  const Comp = client.withRunes(function Comp$() {
    const scope = client.useRuneScope();
    const s = client.useModuleRune(scope, shared);
    hydratingDuringRender = isHydrating();
    return createElement('p', null, s.get().items.length);
  });

  const html = renderToString(createElement(Comp));
  expect(html).toContain('>1<');
  expect(hydratingDuringRender).toBe(false);
  expect(isHydrating()).toBe(false);
  expect(() => {
    shared.items.push('b');
    count.set(1);
  }).not.toThrow();

  const never = new Promise(() => {});
  const SuspComp = client.withRunes(function SuspComp$() {
    client.useRuneScope();
    throw never;
  });

  const stream = await renderToReadableStream(
    createElement(
      Suspense,
      { fallback: createElement('p', null, 'loading') },
      createElement(Comp),
      createElement(SuspComp),
    ),
    { onError() {} },
  );
  expect(isHydrating()).toBe(false);
  expect(() => {
    shared.items.push('c');
    count.set(2);
  }).not.toThrow();
  await stream.cancel();
});

// A Server Component reads a `$derived` where it likes, often in a loop over a list.
test('$derived is computed once however often it is read, and gives the same value', () => {
  const scope = server.useRuneScope();
  const items = server.useStateRune(
    scope,
    Array.from({ length: 20_000 }, (_, i) => ({ price: i + 1 })),
  );
  let runs = 0;
  const max = server.useDerivedRune(scope, () => {
    runs++;
    return Math.max(...items.get().map((item) => item.price));
  });
  let total = 0;
  for (let i = 0; i < 20_000; i++) total += max.get();
  expect(runs).toBe(1);
  expect(total).toBe(20_000 * 20_000);
});

test('two reads of a $derived give the same object, number and promise', () => {
  const scope = server.useRuneScope();
  const items = server.useStateRune(scope, [3, 1, 2]);
  const sorted = server.useDerivedRune(scope, () => [...items.get()].sort());
  const id = server.useDerivedRune(scope, () => Math.random());
  let loads = 0;
  const loaded = server.useDerivedRune(scope, () => {
    loads++;
    return Promise.resolve(loads);
  });
  expect(sorted.get()).toBe(sorted.get());
  expect(id.get()).toBe(id.get());
  expect(loaded.get()).toBe(loaded.get());
  expect(loads).toBe(1);
});

test('$derived sees a write to state that came from a factory, after an assignment too', () => {
  const scope = server.useRuneScope();
  const made = server.proxy({ n: 1 });
  const double = server.useWritableDerivedRune(scope, () => made.n * 2, []);
  const local = server.useStateRune(scope, [1]);
  const size = server.useWritableDerivedRune(scope, () => local.get().length, []);

  double.set(99);
  expect(double.get()).toBe(99);
  made.n = 5;
  expect(double.get()).toBe(10);

  // An assignment is not computed again on the way: fn ran once for each value.
  let runs = 0;
  const counted = server.useWritableDerivedRune(scope, () => (runs++, made.n), []);
  counted.set(7);
  expect(runs).toBe(1);

  size.set(10);
  local.get().push(2);
  expect(size.get()).toBe(2);
});

test('a $derived read in a render never writes shared state', async () => {
  const { setServerRenderCheck } = await import('@re-runes/core');
  setServerRenderCheck(() => true);
  try {
    const scope = server.useRuneScope();
    const count = server.useStateRune(scope, 1);
    const items = server.useStateRune(scope, [1]);
    const double = server.useWritableDerivedRune(scope, () => count.get() * 2 + items.get().length, []);
    const label = server.useDerivedRune(scope, () => `v=${double.get()}`);
    expect(label.get()).toBe('v=3');
    expect(() => {
      double.set(50);
      count.set(2);
      items.get().push(2);
    }).not.toThrow();
    expect(label.get()).toBe('v=6');
  } finally {
    serverRenderCheck();
  }
});
