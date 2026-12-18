import { useQuery } from '@tanstack/react-query';
import { productQuery } from '../shop/queries';
import { shop } from '../shop/instance.rune';

export function ProductDetails({ id }: { id: string }) {
  const details = useQuery(productQuery(id));
  if (details.isPending) return <p>Loading…</p>;
  if (details.isError) return null;

  return (
    <article>
      <h2>{details.data.name}</h2>
      <p>{details.data.price} €</p>
      <button onClick={() => shop.catalog.select(undefined)}>Back</button>
    </article>
  );
}
