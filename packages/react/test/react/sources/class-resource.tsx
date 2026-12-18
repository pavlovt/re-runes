import { useFactory } from '@re-runes/react';
import { Catalog, root, shared } from './class-resource.rune';

export function Shared() {
  const { products, details } = shared;
  if (products.loading && !products.current) return <p data-testid="list">loading</p>;
  return (
    <section>
      <p data-testid="list">{shared.visible.map((product) => product.name).join()}</p>
      <button data-testid="a" onClick={() => shared.select('a')} />
      <button data-testid="b" onClick={() => shared.select('b')} />
      <p data-testid="details">{details.loading && !details.current ? 'loading' : (details.current?.name ?? '-')}</p>
    </section>
  );
}

export function Own() {
  const catalog = useFactory(() => new Catalog([{ id: 'x', name: 'Given', price: 1 }]));
  const { products } = catalog;
  return <p data-testid="list">{(products.current ?? []).map((product) => product.name).join()}</p>;
}

export function Nested() {
  const { catalog } = root;
  const { products } = catalog;
  if (products.loading && !products.current) return <p data-testid="list">loading</p>;
  return <p data-testid="list">{catalog.visible.map((product) => product.name).join()}</p>;
}

export function Fresh() {
  const catalog = useFactory(() => new Catalog());
  const { products } = catalog;
  return <p data-testid="list">{products.loading ? 'loading' : (products.current ?? []).map((product) => product.name).join()}</p>;
}
