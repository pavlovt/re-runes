import { $derived, $state } from '@re-runes/angular';
import { persisted } from '@re-runes/angular/reactivity';
import type { Line } from './api';
import type { Catalog } from './catalog.rune';

export class Cart {
  catalog: Catalog;
  #saved = $state(persisted('cart', { lines: [] as Line[] }));

  count = $derived.by(() => this.lines.reduce((sum, line) => sum + line.quantity, 0));
  total = $derived.by(() =>
    this.lines.reduce((sum, line) => sum + (this.catalog.find(line.productId)?.price ?? 0) * line.quantity, 0),
  );

  constructor(catalog: Catalog) {
    // `$state.raw`, not a plain field: see "Stores that use other stores".
    this.catalog = $state.raw(catalog);
  }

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
