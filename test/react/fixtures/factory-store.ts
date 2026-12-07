// What the transform will generate for factories and objects with getters.
import { computed } from '../../../src/core/graph';
import { proxy, state } from '../../../src/core/proxy';
import { assertNotRendering } from '../../../src/internal';
import { cart } from './store';

export function createCounter() {
  assertNotRendering('createCounter');
  const n = state(0);
  return {
    get count() {
      return n.get();
    },
    increment: () => void n.set(n.get() + 1),
  };
}

export function createList() {
  assertNotRendering('createList');
  return proxy([] as string[]);
}

const size = computed(() => cart.items.length);

export const stats = {
  get size() {
    return size.get();
  },
};
