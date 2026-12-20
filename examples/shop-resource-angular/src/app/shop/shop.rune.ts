import { $state } from '@re-runes/angular';
import type { Product, User } from './api';
import { Cart } from './cart.rune';
import { Catalog } from './catalog.rune';
import { Checkout } from './checkout.rune';
import { Orders } from './orders.rune';
import { Session } from './session.rune';

// What a server already has. Without it, the browser asks.
export type ShopData = { products?: Product[]; user?: User | null };

export class Shop {
  catalog: Catalog;
  session: Session;
  cart: Cart;
  orders: Orders;
  checkout: Checkout;

  constructor(data: ShopData = {}) {
    this.catalog = $state.raw(new Catalog(data.products));
    this.session = $state.raw(new Session(data.user));
    this.cart = $state.raw(new Cart(this.catalog));
    this.orders = $state.raw(new Orders(this.session));
    this.checkout = $state.raw(new Checkout(this.cart, this.session, this.orders));
  }

  async signOut() {
    await this.session.signOut();
    // The orders, the cart and the form are the user's: drop them, so that nobody who signs in next finds them.
    this.orders.history.clear();
    this.cart.clear();
    this.checkout.reset();
  }
}
