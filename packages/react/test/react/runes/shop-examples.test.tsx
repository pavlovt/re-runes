// Signing out in the shop examples (examples/shop-resource and examples/shop-tanstack): the next person to
// sign in finds neither the checkout, nor the cart, nor the orders of the one before.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Header } from '../../../../../examples/shop-tanstack/src/components/Header';
import { OrderHistory } from '../../../../../examples/shop-tanstack/src/components/OrderHistory';
import { shop as tanstackShop } from '../../../../../examples/shop-tanstack/src/shop/instance.rune';
import { queryClient } from '../../../../../examples/shop-tanstack/src/shop/queries';
import { Shop } from '../../../../../examples/shop-resource/src/shop/shop.rune';

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const json = (body: unknown) => Response.json(body);

let requests: string[] = [];
let signedIn: { id: string; name: string } | null = null;
let next: { id: string; name: string }[] = [];

beforeEach(() => {
  localStorage.clear();
  requests = [];
  signedIn = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const request = `${init?.method ?? 'GET'} ${url}`;
      requests.push(request);
      if (request === 'POST /api/session') return json((signedIn = next.shift()!));
      if (request === 'DELETE /api/session') return json(((signedIn = null), null));
      if (request === 'GET /api/me') return json(signedIn);
      if (request.startsWith('GET /api/orders')) return json([{ id: `order-of-${signedIn!.id}`, total: 1, open: true }]);
      throw new Error(`unexpected ${request}`);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  queryClient.clear();
});

test('shop-resource: signOut empties the checkout and the cart', async () => {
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

test('shop-tanstack: B never sees the orders of A, and signing out empties the checkout and the cart', async () => {
  tanstackShop.cart.clear();
  next = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ];
  render(
    <QueryClientProvider client={queryClient}>
      <Header />
      <OrderHistory />
    </QueryClientProvider>,
  );
  await settle();

  fireEvent.click(screen.getByText('Sign in'));
  await settle();
  expect(screen.getByTestId('user').textContent).toBe('A');
  expect((await screen.findByText(/order-of-a/)).textContent).toContain('order-of-a');

  tanstackShop.cart.add('apple');
  tanstackShop.checkout.setAddress({ street: 'Main 1', city: 'Town' });
  tanstackShop.checkout.placed('o-1');

  fireEvent.click(screen.getByText('Sign out'));
  await settle();
  expect(tanstackShop.cart.count).toBe(0);
  expect(tanstackShop.checkout.address).toEqual({ street: '', city: '' });
  expect(tanstackShop.checkout.orderId).toBeNull();
  // A mounted, disabled observer may re-create an empty entry; no data of A may stay.
  expect(
    queryClient.getQueriesData({ queryKey: ['orders'] }).filter(([, data]) => data !== undefined),
  ).toEqual([]);

  fireEvent.click(screen.getByText('Sign in'));
  await settle();
  expect(screen.getByTestId('user').textContent).toBe('B');
  await screen.findByText(/order-of-b/);
  const items = screen.getAllByRole('listitem').map((item) => item.textContent);
  expect(items.join()).toContain('order-of-b');
  expect(items.join()).not.toContain('order-of-a');
  // B's orders were fetched again, not found in A's cache.
  expect(requests.filter((r) => r.startsWith('GET /api/orders'))).toHaveLength(2);
});
