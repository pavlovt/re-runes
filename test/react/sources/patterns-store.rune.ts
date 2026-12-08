// The ways a module can share state, derived values and factories.
import { $derived, $state } from '@re-runes/react';

export const todos = $state({
  items: [] as { done: boolean }[],
  get open(): number {
    return this.items.filter((item) => !item.done).length;
  },
});

let count = $state(0);
const parity = $derived(count % 2 ? 'odd' : 'even');

export const counter = {
  get count() {
    return count;
  },
  get parity() {
    return parity;
  },
};

export function getCount() {
  return count;
}

export function increment() {
  count++;
}

export function createCounter(step = 1) {
  let n = $state(0);
  return {
    get n() {
      return n;
    },
    add: () => void (n += step),
  };
}

export const shared = createCounter(10);

export function reset() {
  todos.items.length = 0;
  count = 0;
}
