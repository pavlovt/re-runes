import { $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';
import { gql } from '../graphql/client';
import { Account } from '../graphql/operations/account';
import { CartDetails } from '../graphql/operations/cart';
import { Home } from '../graphql/operations/catalogue';
import { CheckoutDetails } from '../graphql/operations/orders';
import { Catalogue, SearchBox } from './catalogue.rune';
import { Orders } from './orders.rune';
import { Product } from './product.rune';
import { Router } from './router.rune';
import { Session } from './session.rune';

/**
 * A component that reads an instance starts every resource in its rune fields. In the classes below that is harmless:
 * a resource whose page is not open has no source value, and asks for nothing. The queries without variables have no
 * source, so they are fields of the root, of which a component starts only those that it names: in a class of their own
 * the cart's page would ask for the checkout and the account too.
 */
export class Shop {
  // One part that fails must not take the others with it, so the errors are a part of the answer here.
  home = $state.raw(
    resource(({ signal }) => gql.send(Home, {}, { signal, partial: true }), { staleTime: 60_000, name: 'home' }),
  );
  // What belongs to one visitor has `staleTime` 0: a page that is opened again shows what it had, and asks behind it.
  cart = $state.raw(resource(({ signal }) => gql.send(CartDetails, {}, { signal }), { name: 'cart' }));
  checkout = $state.raw(resource(({ signal }) => gql.send(CheckoutDetails, {}, { signal }), { name: 'checkout' }));
  account = $state.raw(resource(({ signal }) => gql.send(Account, {}, { signal }), { name: 'account' }));

  router: Router;
  session: Session;
  search: SearchBox;
  catalogue: Catalogue;
  product: Product;
  orders: Orders;

  constructor() {
    this.router = $state.raw(new Router());
    this.session = $state.raw(new Session());
    this.search = $state.raw(new SearchBox());
    this.catalogue = $state.raw(new Catalogue(this.router));
    this.product = $state.raw(new Product(this.router));
    this.orders = $state.raw(new Orders(this.router));
  }

  /**
   * Drops every answer that belongs to one visitor, for a sign-in and a sign-out. The session is a cookie that the page
   * cannot read, so no key has the user in it.
   */
  forget() {
    this.cart.clear();
    this.checkout.clear();
    this.account.clear();
    this.orders.list.clear();
    this.orders.one.clear();
    // `viewer` and `viewerCanReview` are in it.
    this.product.details.clear();
  }
}
