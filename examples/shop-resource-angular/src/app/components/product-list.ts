import { ChangeDetectionStrategy, Component } from '@angular/core';
import { shop } from '../shop/instance.rune';

@Component({
  selector: 'app-product-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog.products.loading && !catalog.products.current) {
      <p>Loading…</p>
    } @else if (catalog.products.error && !catalog.products.current) {
      <button (click)="catalog.products.refetch()">Try again</button>
    } @else {
      <section>
        <input placeholder="Search" [value]="catalog.query" (input)="catalog.search($any($event.target).value)" />
        <ul>
          @for (product of catalog.visible; track product.id) {
            <li>
              <button (click)="catalog.select(product.id)">{{ product.name }}</button>, {{ product.price }} €
              <button (click)="shop.cart.add(product.id)">Add to cart</button>
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class ProductList {
  shop = shop;
  catalog = shop.catalog;
}
