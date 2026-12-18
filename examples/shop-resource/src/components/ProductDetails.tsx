import { shop } from '../shop/instance.rune';

export function ProductDetails() {
  const { details } = shop.catalog;
  if (details.loading && !details.current) return <p>Loading…</p>;
  if (!details.current) return null;

  return (
    <article>
      <h2>{details.current.name}</h2>
      <p>{details.current.price} €</p>
      <button onClick={() => shop.catalog.select(undefined)}>Back</button>
    </article>
  );
}
