import { ChangeDetectionStrategy, Component } from '@angular/core';
import { shop } from '../shop/instance.rune';

@Component({
  selector: 'app-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <h1>Shop</h1>
      <span data-testid="cart-count">Cart ({{ shop.cart.count }})</span>{{ ' ' }}
      @if (shop.session.user) {
        <span data-testid="user">{{ shop.session.user.name }}</span>{{ ' ' }}
        <button (click)="shop.session.signOut()">Sign out</button>
      } @else {
        <button (click)="shop.session.signIn()">Sign in</button>
      }
    </header>
  `,
})
export class Header {
  shop = shop;
}
