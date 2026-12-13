// Writes to module state while a component renders on the server. These tests run
// in Node, which counts as the server.
import { afterEach, describe, expect, test } from 'vitest';
import { computed } from '../src/graph';
import { inComponent, setServerRenderCheck } from '../src/guard';
import { derivedField, field, frozenSnapshot, proxy, proxyVersion, raw, state } from '../src/proxy';
import { ReactiveDate, ReactiveMap, ReactiveSet, ReactiveURL } from '../src/reactivity';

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
    ['an assigned $derived', () => {
      const a = computed(() => 1);
      return [() => a.set(2), () => a.get()];
    }],
    ['an assigned $derived field', () => {
      const a = derivedField({}, 'n', () => 1);
      return [() => a.set(2), () => a.peek()];
    }],
    ['a ReactiveMap', () => {
      const a = new ReactiveMap<string, number>();
      return [() => a.set('n', 1), () => a.size];
    }],
    ['a ReactiveSet', () => {
      const a = new ReactiveSet<number>();
      return [() => a.add(1), () => a.size];
    }],
    ['a ReactiveDate', () => {
      const a = new ReactiveDate(0);
      return [() => a.setTime(5), () => a.getTime()];
    }],
    ['a ReactiveURL', () => {
      const a = new ReactiveURL('https://example.com/');
      return [() => (a.pathname = '/x'), () => a.href];
    }],
    ['the parameters of a ReactiveURL', () => {
      const a = new ReactiveURL('https://example.com/');
      return [() => a.searchParams.set('q', '1'), () => a.href];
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

test('module state reached during a render still follows module state it holds', () => {
  const grand = proxy({ n: 1 });
  const parent = proxy({ child: { grand } });
  inComponent(() => parent.child);
  const snap = frozenSnapshot(parent);
  grand.n = 2;
  expect(frozenSnapshot(parent).child.grand.n).toBe(2);
  expect(frozenSnapshot(parent)).not.toBe(snap);
});

describe('a render that something else reports', () => {
  afterEach(() => setServerRenderCheck(() => false));

  test('is guarded too', () => {
    const a = state(1);
    setServerRenderCheck(() => true);
    expect(() => a.set(2)).toThrow(MESSAGE);
  });
});
