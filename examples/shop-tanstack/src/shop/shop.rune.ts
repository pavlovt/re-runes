import { $state } from '@re-runes/react';
import { Cart } from './cart.rune';
import { Catalog } from './catalog.rune';
import { Checkout } from './checkout.rune';
import { Orders } from './orders.rune';

export class Shop {
  catalog: Catalog;
  cart: Cart;
  orders: Orders;
  checkout: Checkout;

  constructor() {
    this.catalog = $state.raw(new Catalog());
    this.cart = $state.raw(new Cart());
    this.orders = $state.raw(new Orders());
    this.checkout = $state.raw(new Checkout());
  }
}
