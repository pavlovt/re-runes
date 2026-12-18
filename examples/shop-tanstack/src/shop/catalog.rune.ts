import { $state } from '@re-runes/react';
import type { Product } from './api';

// What the customer is doing. The products themselves are queries (see queries.ts).
export class Catalog {
  query = $state('');
  selected = $state<string | undefined>();

  filter(products: readonly Product[]) {
    const query = this.query.trim().toLowerCase();
    return query ? products.filter((p) => p.name.toLowerCase().includes(query)) : products;
  }

  search(query: string) {
    this.query = query;
  }

  select(id: string | undefined) {
    this.selected = id;
  }
}
