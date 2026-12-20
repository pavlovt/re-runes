import { $derived, $state } from '@re-runes/angular';
import { api, type Address } from './api';
import type { Cart } from './cart.rune';
import type { Orders } from './orders.rune';
import type { Session } from './session.rune';

export class Checkout {
  cart: Cart;
  session: Session;
  orders: Orders;
  address = $state<Address>({ street: '', city: '' });
  placing = $state(false);
  error = $state<string | null>(null);
  orderId = $state<string | null>(null);

  canPlace = $derived.by(
    () =>
      this.cart.count > 0 &&
      this.session.signedIn &&
      this.address.street.trim() !== '' &&
      this.address.city.trim() !== '' &&
      !this.placing,
  );

  constructor(cart: Cart, session: Session, orders: Orders) {
    this.cart = $state.raw(cart);
    this.session = $state.raw(session);
    this.orders = $state.raw(orders);
  }

  setAddress(address: Partial<Address>) {
    Object.assign(this.address, address);
  }

  // Back to an empty form, for the next customer.
  reset() {
    this.address = { street: '', city: '' };
    this.placing = false;
    this.error = null;
    this.orderId = null;
  }

  async place() {
    if (!this.canPlace) return;
    this.placing = true;
    this.error = null;
    try {
      const order = await api.placeOrder({
        lines: $state.snapshot(this.cart.lines),
        address: $state.snapshot(this.address),
      });
      this.orderId = order.id;
      this.cart.clear();
      // The new order is on the server: fetch the lists again.
      await this.orders.history.invalidate();
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    } finally {
      this.placing = false;
    }
  }
}
