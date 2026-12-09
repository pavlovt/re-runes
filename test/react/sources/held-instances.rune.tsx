// An instance of a class with runes held in a plain field of another instance.
import { $derived, $state } from '@re-runes/react';

export class Cart {
  count = $state(0);
  add() {
    this.count++;
  }
}

/** No runes of its own. */
export class PlainShop {
  cart = new Cart();
}

/** Runes of its own, and a plain field holding another instance. */
export class MixedShop {
  name = $state('shop');
  cart = new Cart();
}

/** Reads the other instance through a plain field. */
export class Checkout {
  cart: Cart;
  ready = $derived.by(() => this.cart.count > 0);
  constructor(cart: Cart) {
    this.cart = cart;
  }
}

/** The right way: a $state.raw field. */
export class RawShop {
  cart = $state.raw(new Cart());
}

export const plainShop = new PlainShop();
export const mixedShop = new MixedShop();
export const checkout = new Checkout(new Cart());
export const rawShop = new RawShop();

export function ShowPlain() {
  return <p data-testid="plain">{plainShop.cart.count}</p>;
}
export function ShowMixed() {
  return <p data-testid="mixed">{mixedShop.name} {mixedShop.cart.count}</p>;
}
export function ShowCheckout() {
  return <p data-testid="checkout">{String(checkout.ready)}</p>;
}
export function ShowRaw() {
  return <p data-testid="raw">{rawShop.cart.count}</p>;
}
