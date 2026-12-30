import { cart, visits } from './cart.rune';

export function CartView() {
  return (
    <p
      onClick={() => {
        cart.add('a');
        visits.open();
      }}
    >
      {cart.size} in the cart, opened {visits.opened}
    </p>
  );
}
