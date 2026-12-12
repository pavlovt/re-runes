import { $state } from '@re-runes/react';

let n = $state(1);
export const totals = $state({ items: [1, 2] });

export function getTotal() {
  return totals.items.reduce((a, b) => a + b, 0);
}

export const counter = {
  count: () => n,
  inc() {
    n++;
  },
};

export function createCounter() {
  let c = $state(0);
  return { count: () => c, inc: () => c++ };
}

export const twice = (x: number) => x * 2;
