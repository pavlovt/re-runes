import { $derived, $state } from '@re-runes/react';

export const cart = $state({ items: ['apple', 'pear'] });

const count = $derived(cart.items.length);

export const totals = {
  get count() {
    return count;
  },
};

export function addItem() {
  cart.items.push('plum');
}
