import { $derived, $state } from '@re-runes/react';

export function createCounter(start = 0) {
  let count = $state(start);
  const history = $state<number[]>([]);
  const double = $derived(count * 2);

  return {
    get count() {
      return count;
    },
    get double() {
      return double;
    },
    history,
    increment() {
      history.push(count);
      count += 1;
    },
  };
}

export const createList = (names: string[]) => {
  const list = $state(names);
  return list;
};

export const shared = createCounter(1);
