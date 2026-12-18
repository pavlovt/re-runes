import { ChangeDetectionStrategy, Component } from '@angular/core';
import { shop } from '../shop/instance.rune';

@Component({
  selector: 'app-order-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shop.session.signedIn) {
      <section aria-label="Orders">
        <button (click)="orders.show(orders.filter === 'all' ? 'open' : 'all')">showing {{ orders.filter }}</button>
        @if (orders.history.loading && !orders.history.current) {
          <p>Loading…</p>
        }
        <ul>
          @for (order of orders.history.current; track order.id) {
            <li>{{ order.id }}: {{ order.total }} €</li>
          }
        </ul>
      </section>
    }
  `,
})
export class OrderHistory {
  shop = shop;
  orders = shop.orders;
}
