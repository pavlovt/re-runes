import { $derived, $state } from '@re-runes/react';
import type { Address } from './api';

// The form. Sending it is a mutation (see CheckoutForm.tsx), which knows whether it is pending or failed.
export class Checkout {
  address = $state<Address>({ street: '', city: '' });
  orderId = $state<string | null>(null);

  filled = $derived.by(() => this.address.street.trim() !== '' && this.address.city.trim() !== '');

  setAddress(address: Partial<Address>) {
    Object.assign(this.address, address);
  }

  // Back to an empty form, for the next customer.
  reset() {
    this.address = { street: '', city: '' };
    this.orderId = null;
  }

  placed(orderId: string) {
    this.orderId = orderId;
  }
}
