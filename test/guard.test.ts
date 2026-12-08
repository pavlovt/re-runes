// Writes to module state while a component renders on the server. These tests run
// in Node, which counts as the server.
import { afterEach, describe, expect, test } from 'vitest';
import { inComponent, setServerRenderCheck } from '../src/core/guard';
import { field, proxy, proxyVersion, raw, state } from '../src/core/proxy';

const MESSAGE = 'while rendering on the server';

class Counter {
  count = field(this, 'count', 0);
}

describe('module state', () => {
  // Each makes state, outside a render, and returns a write to it and a read.
  test.each<[string, () => [() => unknown, () => unknown]]>([
    ['$state', () => {
      const a = state(1);
      return [() => a.set(2), () => a.get()];
    }],
    ['$state.raw', () => {
      const a = raw(1);
      return [() => a.set(2), () => a.get()];
    }],
    ['a property', () => {
      const a = proxy({ n: 1 });
      return [() => (a.n = 2), () => a.n];
    }],
    ['a deletion', () => {
      const a = proxy<{ n?: number }>({ n: 1 });
      return [() => delete a.n, () => a.n];
    }],
    ['push', () => {
      const a = proxy([1]);
      return [() => a.push(2), () => a.length];
    }],
    ['an object first reached during the render', () => {
      const a = proxy({ inner: { n: 1 } });
      return [() => (a.inner.n = 2), () => a.inner.n];
    }],
    ['a class field', () => {
      const a = new Counter();
      return [() => a.count.set(1), () => a.count.get()];
    }],
  ])('cannot be written during a render: %s', (_, make) => {
    const [write, read] = make();
    const before = read();
    expect(() => inComponent(write)).toThrow(MESSAGE);
    expect(read()).toBe(before);
    expect(write).not.toThrow();
    expect(read()).not.toBe(before);
  });

  test('can be read during a render', () => {
    const a = proxy({ inner: { n: 1 } });
    expect(inComponent(() => a.inner.n)).toBe(1);
  });
});

test('state created during the render can be written in it', () => {
  inComponent(() => {
    const a = state(1);
    const b = proxy({ list: [1] });
    const c = new Counter();
    a.set(2);
    b.list.push(2);
    c.count.set(1);
    expect([a.get(), b.list.length, c.count.get()]).toEqual([2, 2, 1]);
  });
});

test('module state does not remember what a render holds it in', () => {
  const item = proxy({ n: 1 });
  const local = inComponent(() => proxy({ item }));
  const before = proxyVersion(local)!.peek();
  item.n = 2;
  expect(proxyVersion(local)!.peek()).toBe(before);
});

describe('a render that something else reports', () => {
  afterEach(() => setServerRenderCheck(() => false));

  test('is guarded too', () => {
    const a = state(1);
    setServerRenderCheck(() => true);
    expect(() => a.set(2)).toThrow(MESSAGE);
  });
});
