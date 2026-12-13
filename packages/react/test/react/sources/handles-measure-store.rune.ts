import { $state } from '@re-runes/react';

export const cart = $state({
  items: Array.from({ length: 50 }, (_, i) => ({ id: i, price: i + 1 })),
  discount: 0,
});

export function resetCart(): void {
  cart.items = Array.from({ length: 50 }, (_, i) => ({ id: i, price: i + 1 }));
  cart.discount = 0;
}
