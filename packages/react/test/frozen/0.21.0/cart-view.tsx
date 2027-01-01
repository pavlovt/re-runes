import { useRuneScope, useModuleRune, withRunes as $$withRunes } from "@re-runes/react/internal";
import { cart, visits } from './cart.rune';
const useCartView$ = CartView$;
export const CartView = $$withRunes(function CartView() {
  return useCartView$();
});
function CartView$() {
  const $$scope = useRuneScope();
  const _cart = useModuleRune($$scope, cart, ["size"]);
  const _visits = useModuleRune($$scope, visits, ["opened"]);
  return <p onClick={() => {
    _cart.get().add('a');
    _visits.get().open();
  }}>
      {_cart.get().size} in the cart, opened {_visits.get().opened}
    </p>;
}