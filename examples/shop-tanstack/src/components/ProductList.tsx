import { useQuery } from '@tanstack/react-query';
import { productsQuery } from '../shop/queries';
import { shop } from '../shop/instance.rune';

export function ProductList() {
  const { catalog } = shop;
  const products = useQuery(productsQuery);
  if (products.isPending) return <p>Loading…</p>;
  if (products.isError) return <button onClick={() => products.refetch()}>Try again</button>;

  return (
    <section>
      <input placeholder="Search" value={catalog.query} onChange={(event) => catalog.search(event.target.value)} />
      <ul>
        {catalog.filter(products.data).map((product) => (
          <li key={product.id}>
            <button onClick={() => catalog.select(product.id)}>{product.name}</button>, {product.price} €
            <button onClick={() => shop.cart.add(product.id)}>Add to cart</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
