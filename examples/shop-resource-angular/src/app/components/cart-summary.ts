import { ChangeDetectionStrategy, Component } from '@angular/core';
import { shop } from '../shop/instance.rune';

@Component({
  selector: 'app-cart-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (cart.count === 0) {
      <p>Your cart is empty.</p>
    } @else {
      <section aria-label="Cart">
        <ul>
          @for (line of cart.lines; track line.productId) {
            <li>
              {{ cart.catalog.find(line.productId)?.name ?? 'Unknown product' }}
              <input
                type="number"
                [value]="line.quantity"
                (input)="cart.setQuantity(line.productId, +$any($event.target).value)"
              />
            </li>
          }
        </ul>
        <p>{{ cart.count }} items, {{ cart.total }} €</p>
      </section>
    }
  `,
})
export class CartSummary {
  cart = shop.cart;
}
