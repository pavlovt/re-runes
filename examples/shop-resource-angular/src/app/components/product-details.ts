import { ChangeDetectionStrategy, Component } from '@angular/core';
import { shop } from '../shop/instance.rune';

@Component({
  selector: 'app-product-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (details.loading && !details.current) {
      <p>Loading…</p>
    } @else if (details.current) {
      <article>
        <h2>{{ details.current.name }}</h2>
        <p>{{ details.current.price }} €</p>
        <button (click)="shop.catalog.select(undefined)">Back</button>
      </article>
    }
  `,
})
export class ProductDetails {
  shop = shop;
  details = shop.catalog.details;
}
