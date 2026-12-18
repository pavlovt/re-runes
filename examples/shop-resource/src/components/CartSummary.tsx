import { shop } from '../shop/instance.rune';

export function CartSummary() {
  const { cart } = shop;
  if (cart.count === 0) return <p>Your cart is empty.</p>;

  return (
    <section aria-label="Cart">
      <ul>
        {cart.lines.map((line) => (
          <li key={line.productId}>
            {cart.catalog.find(line.productId)?.name ?? 'Unknown product'}
            <input
              type="number"
              value={line.quantity}
              onChange={(event) => cart.setQuantity(line.productId, Number(event.target.value))}
            />
          </li>
        ))}
      </ul>
      <p>
        {cart.count} items, {cart.total} €
      </p>
    </section>
  );
}
