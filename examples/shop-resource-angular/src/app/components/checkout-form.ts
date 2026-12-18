import { ChangeDetectionStrategy, Component } from '@angular/core';
import { shop } from '../shop/instance.rune';

@Component({
  selector: 'app-checkout-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (checkout.orderId) {
      <p>Thank you! Your order is {{ checkout.orderId }}.</p>
    } @else if (!session.signedIn) {
      <p>Sign in to place your order.</p>
    } @else {
      <form (submit)="$event.preventDefault(); checkout.place()">
        <input
          placeholder="Street"
          [value]="checkout.address.street"
          (input)="checkout.setAddress({ street: $any($event.target).value })"
        />
        <input
          placeholder="City"
          [value]="checkout.address.city"
          (input)="checkout.setAddress({ city: $any($event.target).value })"
        />
        @if (checkout.error) {
          <p role="alert">{{ checkout.error }}</p>
        }
        <button [disabled]="!checkout.canPlace">{{ checkout.placing ? 'Placing…' : 'Place order' }}</button>
      </form>
    }
  `,
})
export class CheckoutForm {
  checkout = shop.checkout;
  session = shop.session;
}
