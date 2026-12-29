// `update`, `for` and `resourceGroup` as a template shows them, and `searchParam` with a router (M62). What they do is
// tested in packages/core/test/resource-writes.test.ts.
import { computed, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, expectTypeOf, it } from 'vitest';
import { resource, resourceGroup, searchParam, type ResourceGroup } from '../src/reactivity.ts';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

it('a pushed part, a late answer of a write, and a group', async () => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const id = signal('shirt');
  const asked: string[] = [];
  const visitor = resourceGroup('visitor', { clearOnRestore: true });
  expectTypeOf(visitor).toEqualTypeOf<ResourceGroup>();
  const product = resource(
    () => id(),
    async (id) => {
      asked.push(id);
      return { id, stock: 5 };
    },
    { staleTime: Infinity, groups: [visitor] },
  );
  const cart = resource(
    async () => {
      asked.push('cart');
      return { lines: 1 };
    },
    { staleTime: Infinity, groups: [visitor] },
  );
  const text = computed(() => `${product.current?.id} ${product.current?.stock}, cart ${cart.current?.lines}`);
  void text();
  await tick();
  product.update((current) => ({ ...current, stock: 4 }));
  await tick();
  expect(text()).toBe('shirt 4, cart 1');

  id.set('lamp');
  await tick();
  product.set({ id: 'shirt', stock: 1 }, { for: 'shirt' });
  await tick();
  expect(text()).toBe('lamp 5, cart 1');
  id.set('shirt');
  await tick();
  expect(text()).toBe('shirt 1, cart 1');

  asked.length = 0;
  void visitor.invalidate();
  // What the write answered is not asked for again.
  cart.set({ lines: 2 });
  await tick();
  expect([text(), asked]).toEqual(['shirt 5, cart 2', ['shirt']]);
  visitor.clear();
  await tick();
  expect(text()).toBe('shirt 5, cart 1');

  // Two writes whose answers come in the other order, and one of a visitor who leaves.
  const [first, second] = [visitor.begin(), cart.begin()];
  expect(second.set({ lines: 4 })).toBe(true);
  expect(first.set(cart, { lines: 3 })).toBe(false);
  expect(first.set(product, { id: 'shirt', stock: 2 }, { for: 'shirt' })).toBe(true);
  await tick();
  expect(text()).toBe('shirt 2, cart 4');
  const left = visitor.begin();
  visitor.clear();
  expect([left.cleared, left.set(cart, { lines: 9 })]).toEqual([true, false]);
  await tick();
  expect(text()).toBe('shirt 5, cart 1');

  // The browser shows the page again from its back/forward cache.
  cart.set({ lines: 8 });
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  await tick();
  expect(text()).toBe('shirt 5, cart 1');

  const wrong = () => {
    // @ts-expect-error a number is no id
    product.set({ id: 'shirt', stock: 1 }, { for: 1 });
  };
  void wrong;
});

it('a resource of a module asks only while `when` holds, though it is followed for ever', async () => {
  const page = signal('home');
  const asked: string[] = [];
  // As in a module: nothing ever stops it.
  const cart = resource(async () => (asked.push('cart'), asked.length), { when: () => page() === 'cart' });
  const text = computed(() => `${cart.current} ${cart.loading}`);
  void text();
  await tick();
  expect([text(), asked]).toEqual(['undefined false', []]);
  page.set('cart');
  await tick();
  expect(text()).toBe('1 false');
  page.set('home');
  await tick();
  cart.set(9);
  void cart.invalidate();
  cart.clear();
  cart.set(10);
  await tick();
  expect([cart.current, asked]).toEqual([10, ['cart']]);
  page.set('cart');
  await tick();
  expect([cart.current, asked]).toEqual([2, ['cart', 'cart']]);
});

it('searchParam hears a router', async () => {
  let tell = () => {};
  (globalThis as { navigation?: unknown }).navigation = {
    addEventListener: (_: string, fn: () => void) => void (tell = fn),
    removeEventListener: () => {},
  };
  const page = searchParam('page', { default: 1, parse: Number });
  const shown = computed(() => page.current);
  expect(shown()).toBe(1);
  window.history.pushState(null, '', '?page=2');
  tell();
  await tick();
  expect(shown()).toBe(2);
  window.history.replaceState(null, '', window.location.pathname);
  delete (globalThis as { navigation?: unknown }).navigation;
});
