import { $derived, $state } from '@re-runes/react';
import { cart } from './store.rune';

export function createCounter() {
  let n = $state(0);
  return {
    get count() {
      return n;
    },
    increment: () => void n++,
  };
}

export function createList() {
  const list = $state([] as string[]);
  return list;
}

const size = $derived(cart.items.length);

export const stats = {
  get size() {
    return size;
  },
};
