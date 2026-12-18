import { useQuery } from '@tanstack/react-query';
import { productsQuery } from '../shop/queries';
import { shop } from '../shop/instance.rune';

export function CartSummary() {
  const { cart } = shop;
  const { data: products } = useQuery(productsQuery);
  if (cart.count === 0) return <p>Your cart is empty.</p>;

  const find = (id: string) => products?.find((product) => product.id === id);
  const total = cart.lines.reduce((sum, line) => sum + (find(line.productId)?.price ?? 0) * line.quantity, 0);

  return (
    <section aria-label="Cart">
      <ul>
        {cart.lines.map((line) => (
          <li key={line.productId}>
            {find(line.productId)?.name ?? 'Unknown product'}
            <input
              type="number"
              value={line.quantity}
              onChange={(event) => cart.setQuantity(line.productId, Number(event.target.value))}
            />
          </li>
        ))}
      </ul>
      <p>
        {cart.count} items, {total} €
      </p>
    </section>
  );
}
