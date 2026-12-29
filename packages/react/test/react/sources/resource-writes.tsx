import { cart, page, product } from './resource-writes.rune';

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
