import { $derived, $state } from '@re-runes/react';
import { resource, type Resource } from '@re-runes/react/reactivity';

export type Product = { id: string; name: string; price: number };

/** What the test answers by hand. */
export const calls: { kind: 'products' | 'product'; id?: string; signal: AbortSignal; answer: (value: any) => void }[] = [];
const api = {
  products: (signal: AbortSignal) =>
    new Promise<Product[]>((resolve) => calls.push({ kind: 'products', signal, answer: resolve })),
  product: (id: string, signal: AbortSignal) =>
    new Promise<Product>((resolve) => calls.push({ kind: 'product', id, signal, answer: resolve })),
};

export class Catalog {
  products: Resource<Product[]>;
  selected = $state<string | undefined>();
  details: Resource<Product>;
  query = $state('');
  #byId = $derived.by(() => new Map((this.products.current ?? []).map((product) => [product.id, product])));
  visible = $derived.by(() => {
    const query = this.query.trim().toLowerCase();
    const products = this.products.current ?? [];
    return query ? products.filter((p) => p.name.toLowerCase().includes(query)) : products;
  });

  constructor(products?: Product[]) {
    this.products = $state.raw(
      resource((context) => api.products(context.signal), { initial: products, staleTime: 60_000, name: 'products' }),
    );
    this.details = $state.raw(
      resource(
        () => this.selected,
        (id, { signal }) => api.product(id, signal),
        { staleTime: 60_000, name: 'product details' },
      ),
    );
  }

  find(id: string) {
    return this.#byId.get(id);
  }

  select(id: string | undefined) {
    this.selected = id;
  }
}

export const shared = new Catalog();

export class Root {
  catalog: Catalog;
  constructor() {
    this.catalog = $state.raw(new Catalog());
  }
}

export const root = new Root();
