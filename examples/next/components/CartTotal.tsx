'use client';

// Shared state through a barrel, with no runes and no rune file named here.
import { totals } from '@/stores';

export function CartTotal() {
  return <p data-testid="total">Items in cart: {totals.count}</p>;
}
