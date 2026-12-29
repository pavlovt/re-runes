// `clear()` just after the page that reads the resource was left, as packages/react/test/react/runes/resource-leave.test.tsx.
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { resource, type Resource } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

function app(make: (requests: AbortSignal[]) => Resource<string>, shared: boolean) {
  const requests: AbortSignal[] = [];
  const path = ref('/cart');
  let cart!: Resource<string>;
  if (shared) cart = make(requests);
  const Cart = defineComponent(() => {
    if (!shared) cart = make(requests);
    return () => h('p', cart.current ?? 'loading');
  });
  const w = mount(defineComponent(() => () => (path.value === '/cart' ? h(Cart) : h('p', 'home'))));
  return { requests, path, w, clear: () => cart.clear() };
}
const make = (requests: AbortSignal[]) =>
  resource(({ signal }) => (requests.push(signal), Promise.resolve('two shirts')), { staleTime: Infinity });

it('a resource of the page asks for nothing: Vue renders the next page before the request is sent', async () => {
  const { requests, path, w, clear } = app(make, false);
  await settle();
  expect(w.text()).toBe('two shirts');
  path.value = '/';
  clear();
  await settle();
  expect(w.text()).toBe('home');
  expect(requests).toHaveLength(1);
  w.unmount();
});

it('it asks if the page is left later than that, as with a router that waits for its guards', async () => {
  const { requests, path, w, clear } = app(make, false);
  await settle();
  void Promise.resolve().then(() => {}).then(() => (path.value = '/'));
  clear();
  await settle();
  expect(w.text()).toBe('home');
  expect(requests).toHaveLength(2);
  w.unmount();
});

it('a resource made at module level asks, since nothing stops it', async () => {
  const { requests, path, w, clear } = app(make, true);
  await settle();
  path.value = '/';
  clear();
  await settle();
  expect(w.text()).toBe('home');
  expect(requests).toHaveLength(2);
  w.unmount();
});
