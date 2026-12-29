import { cart, page, product, wishes } from './resource-writes.rune';

export function Product() {
  return (
    <p data-testid="product">
      {product.current ? `${product.current.id} ${product.current.stock}` : 'none'}, cart {cart.current?.lines ?? 'none'}
    </p>
  );
}

export function Page() {
  return <p data-testid="page">{page.current}</p>;
}

export function Wishes() {
  return <p data-testid="wishes">{wishes.current ?? 'none'}</p>;
}
