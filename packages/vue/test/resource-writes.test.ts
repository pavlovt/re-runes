// `update`, `for` and `resourceGroup` as a component shows them, and `searchParam` with a router (M62). What they do is
// tested in packages/core/test/resource-writes.test.ts.
import { mount } from '@vue/test-utils';
import { expect, expectTypeOf, it } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { resource, resourceGroup, searchParam, type ResourceGroup } from '../src/reactivity';

const tick = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
};

it('a pushed part, a late answer of a write, and a group', async () => {
  const id = ref('shirt');
  const asked: string[] = [];
  const visitor = resourceGroup('visitor', { clearOnRestore: true });
  expectTypeOf(visitor).toEqualTypeOf<ResourceGroup>();
  const product = resource(
    () => id.value,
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
  const w = mount(defineComponent(() => () => h('p', `${product.current?.id} ${product.current?.stock}, cart ${cart.current?.lines}`)));
  const text = () => w.text();
  await tick();
  product.update((current) => ({ ...current, stock: 4 }));
  await tick();
  expect(text()).toBe('shirt 4, cart 1');

  id.value = 'lamp';
  await tick();
  product.set({ id: 'shirt', stock: 1 }, { for: 'shirt' });
  await tick();
  expect(text()).toBe('lamp 5, cart 1');
  id.value = 'shirt';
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
  w.unmount();
});

it('a resource of a module asks only while `when` holds, though it is followed for ever', async () => {
  const page = ref('home');
  const asked: string[] = [];
  // As in a module: nothing ever stops it.
  const cart = resource(async () => (asked.push('cart'), asked.length), { when: () => page.value === 'cart' });
  const w = mount(defineComponent(() => () => h('p', `${cart.current} ${cart.loading}`)));
  await tick();
  expect([w.text(), asked]).toEqual(['undefined false', []]);
  page.value = 'cart';
  await tick();
  expect(w.text()).toBe('1 false');
  w.unmount();
  page.value = 'home';
  cart.set(9);
  void cart.invalidate();
  cart.clear();
  cart.set(10);
  await tick();
  expect([cart.current, asked]).toEqual([10, ['cart']]);
  page.value = 'cart';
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
  const w = mount(defineComponent(() => () => h('p', page.current)));
  const shown = () => Number(w.text());
  expect(shown()).toBe(1);
  window.history.pushState(null, '', '?page=2');
  tell();
  await tick();
  expect(shown()).toBe(2);
  window.history.replaceState(null, '', window.location.pathname);
  delete (globalThis as { navigation?: unknown }).navigation;
  w.unmount();
});
