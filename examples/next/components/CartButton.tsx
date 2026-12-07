'use client';

import { addItem, totals } from '@/stores/cart.rune';

export function CartButton() {
  return <button onClick={() => addItem()}>Add to cart ({totals.count})</button>;
}
