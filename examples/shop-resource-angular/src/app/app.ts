import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CartSummary } from './components/cart-summary';
import { CheckoutForm } from './components/checkout-form';
import { Failures } from './components/failures';
import { Header } from './components/header';
import { OrderHistory } from './components/order-history';
import { ProductDetails } from './components/product-details';
import { ProductList } from './components/product-list';
import { shop } from './shop/instance.rune';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CartSummary, CheckoutForm, Failures, Header, OrderHistory, ProductDetails, ProductList],
  template: `
    <app-header />
    <app-failures />
    <main>
      @if (shop.catalog.selected) {
        <app-product-details />
      } @else {
        <app-product-list />
      }
    </main>
    <app-cart-summary />
    <app-checkout-form />
    <app-order-history />
  `,
})
export class App {
  shop = shop;
}
