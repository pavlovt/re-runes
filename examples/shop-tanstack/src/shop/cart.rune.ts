import { $derived, $state } from '@re-runes/react';
import { persisted } from '@re-runes/react/reactivity';
import type { Line } from './api';

// Prices are server data, so the total is worked out where the products are, in the component.
export class Cart {
  #saved = $state(persisted('cart', { lines: [] as Line[] }));

  count = $derived.by(() => this.lines.reduce((sum, line) => sum + line.quantity, 0));

  get lines(): readonly Line[] {
    return this.#saved.current.lines;
  }

  add(productId: string) {
    const line = this.#saved.current.lines.find((l) => l.productId === productId);
    if (line) line.quantity++;
    else this.#saved.current.lines.push({ productId, quantity: 1 });
  }

  setQuantity(productId: string, quantity: number) {
    const lines = this.#saved.current.lines;
    const index = lines.findIndex((l) => l.productId === productId);
    if (index === -1) return;
    if (quantity <= 0) lines.splice(index, 1);
    else lines[index]!.quantity = quantity;
  }

  clear() {
    this.#saved.current.lines = [];
  }
}
