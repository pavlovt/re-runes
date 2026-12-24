// Signing out in examples/shop-resource-angular: the next person to sign in finds neither the checkout nor the cart.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Shop } from '../../../examples/shop-resource-angular/src/app/shop/shop.rune';

// Node 26 has its own localStorage global, which hides jsdom's.
declare const jsdom: { window: Window };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: jsdom.window.localStorage });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(null)));
});
afterEach(() => vi.unstubAllGlobals());

test('signOut empties the checkout and the cart', async () => {
  const shop = new Shop({ products: [{ id: 'apple', name: 'Apple', price: 2 }], user: { id: 'a', name: 'A' } });
  shop.cart.add('apple');
  shop.checkout.setAddress({ street: 'Main 1', city: 'Town' });
  shop.checkout.orderId = 'o-1';
  shop.checkout.error = 'failed';
  shop.checkout.placing = true;
  expect(shop.cart.count).toBe(1);

  await shop.signOut();

  expect(shop.session.user).toBeNull();
  expect(shop.cart.count).toBe(0);
  expect(shop.checkout.address).toEqual({ street: '', city: '' });
  expect(shop.checkout.orderId).toBeNull();
  expect(shop.checkout.error).toBeNull();
  expect(shop.checkout.placing).toBe(false);
});
