import { $derived, $state } from '@re-runes/angular';
// `resource` from re-runes, not the `resource` of @angular/core, which means something else.
import { resource, type Resource } from '@re-runes/angular/reactivity';
import { api, type Product } from './api';
import { requests } from './failures.rune';

export class Catalog {
  // The list comes from the server. It is a resource: it has `current`, `loading` and `error`,
  // fetches when a component first reads it, and stops when the last one goes.
  products: Resource<Product[]>;
  // The product that the customer looks at, and its details. Each product is fetched once:
  // going back to one that was seen shows it at once.
  selected = $state<string | undefined>(undefined);
  details: Resource<Product>;
  query = $state('');

  #byId = $derived.by(() => new Map((this.products.current ?? []).map((product) => [product.id, product])));
  visible = $derived.by(() => {
    const query = this.query.trim().toLowerCase();
    const products = this.products.current ?? [];
    return query ? products.filter((p) => p.name.toLowerCase().includes(query)) : products;
  });

  // `products` is what the server already gave, if the page has it: it counts as fresh for a minute.
  constructor(products?: Product[]) {
    this.products = $state.raw(
      resource((context) => api.products(context.signal), { initial: products, staleTime: 60_000, name: 'products', groups: [requests] }),
    );
    this.details = $state.raw(
      resource(
        () => this.selected,
        (id, { signal }) => api.product(id, signal),
        { staleTime: 60_000, name: 'product details', groups: [requests] },
      ),
    );
  }

  find(id: string) {
    return this.#byId.get(id);
  }

  search(query: string) {
    this.query = query;
  }

  select(id: string | undefined) {
    this.selected = id;
  }
}
