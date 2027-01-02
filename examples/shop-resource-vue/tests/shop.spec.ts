// The shop, through its pages. The same spec runs against both builds of the example.
import type { Page } from '@playwright/test';
import { expect, requests, test } from './page';

const products = (page: Page) => page.getByRole('main').getByRole('listitem');
const cart = (page: Page) => page.getByRole('region', { name: 'Cart' });
const orders = (page: Page) => page.getByRole('region', { name: 'Orders' }).getByRole('listitem');

async function open(page: Page, query = '') {
  await page.goto(`/${query}`);
  await expect(products(page)).toHaveCount(4);
}

const add = (page: Page, name: string) =>
  products(page).filter({ hasText: name }).getByRole('button', { name: 'Add to cart' }).click();

test('lists the products with one request, and searches without another', async ({ page }) => {
  await open(page);
  expect(await requests(page, 'GET /api/products')).toBe(1);

  await page.getByPlaceholder('Search').fill('an');
  await expect(products(page)).toHaveText([/Banana/]);
  expect(await requests(page, 'GET /api/products')).toBe(1);
});

test('a product that was seen shows at once, and is not fetched again', async ({ page }) => {
  await open(page);
  await products(page).filter({ hasText: 'Banana' }).getByRole('button', { name: 'Banana' }).click();
  await expect(page.getByRole('heading', { name: 'Banana' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(products(page)).toHaveCount(4);

  await products(page).filter({ hasText: 'Banana' }).getByRole('button', { name: 'Banana' }).click();
  await expect(page.getByRole('heading', { name: 'Banana' })).toBeVisible();
  // No "Loading…" in between: the details were kept.
  await expect(page.getByText('Loading…')).toHaveCount(0);
  expect(await requests(page, 'GET /api/products/banana')).toBe(1);
  expect(await requests(page, 'GET /api/products')).toBe(1);
});

test('the cart adds up, and is kept when the page is reloaded', async ({ page }) => {
  await open(page);
  await add(page, 'Apple');
  await add(page, 'Apple');
  await add(page, 'Banana');
  await expect(page.getByTestId('cart-count')).toHaveText('Cart (3)');
  await expect(cart(page)).toContainText('3 items, 5 €');

  await page.getByRole('spinbutton').first().fill('0');
  await expect(cart(page)).toContainText('1 items, 1 €');

  await page.reload();
  await expect(page.getByTestId('cart-count')).toHaveText('Cart (1)');
  await expect(cart(page)).toContainText('1 items, 1 €');
});

test('a failed list can be tried again', async ({ page }) => {
  await page.goto('/?fail=products');
  await expect(page.getByRole('alert')).toContainText('Could not load: products');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(products(page)).toHaveCount(4);
  expect(await requests(page, 'GET /api/products')).toBe(2);
});

test('the order history waits for the customer, and the server applies the filter', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('region', { name: 'Orders' })).toHaveCount(0);
  expect(await requests(page, 'GET /api/orders')).toBe(0);

  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('user')).toHaveText('Ada');
  await expect(orders(page)).toHaveText(['o1: 12 €', 'o2: 7 €']);

  // The list before is dimmed, not taken away, until the next one comes.
  const list = page.getByRole('region', { name: 'Orders' }).getByRole('list');
  await page.getByRole('button', { name: 'showing all' }).click();
  await expect(list).toHaveAttribute('aria-busy', 'true');
  await expect(orders(page)).toHaveCount(2);
  await expect(orders(page)).toHaveText(['o2: 7 €']);
  await expect(list).toHaveAttribute('aria-busy', 'false');
  expect(await requests(page, 'GET /api/orders')).toBe(2);

  // Back to the first filter: its list was kept, and it is fresh.
  await page.getByRole('button', { name: 'showing open' }).click();
  await expect(orders(page)).toHaveText(['o1: 12 €', 'o2: 7 €']);
  expect(await requests(page, 'GET /api/orders')).toBe(2);

  await page.reload();
  await expect(page.getByTestId('user')).toHaveText('Ada');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Orders' })).toHaveCount(0);

  // Signing out cleared the orders: signing in again fetches them, it is not shown the kept list.
  const before = await requests(page, 'GET /api/orders');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(orders(page)).toHaveText(['o1: 12 €', 'o2: 7 €']);
  expect(await requests(page, 'GET /api/orders')).toBe(before + 1);
});

test('placing an order empties the cart and fetches the history again', async ({ page }) => {
  await open(page);
  await add(page, 'Apple');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(orders(page)).toHaveCount(2);
  const before = await requests(page, 'GET /api/orders');

  await page.getByPlaceholder('Street').fill('Main street 1');
  await page.getByPlaceholder('City').fill('Sofia');
  await page.getByRole('button', { name: 'Place order' }).click();

  await expect(page.getByText('Thank you! Your order is o3.')).toBeVisible();
  await expect(page.getByTestId('cart-count')).toHaveText('Cart (0)');
  await expect(orders(page)).toHaveText(['o1: 12 €', 'o2: 7 €', 'o3: 2 €']);
  expect(await requests(page, 'GET /api/orders')).toBe(before + 1);
});

test('a failed order shows the error and keeps the cart', async ({ page }) => {
  await open(page, '?fail=place');
  await add(page, 'Cherry');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByPlaceholder('Street').fill('Main street 1');
  await page.getByPlaceholder('City').fill('Sofia');

  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('alert')).toHaveText('Request failed (500)');
  await expect(page.getByTestId('cart-count')).toHaveText('Cart (1)');

  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByText(/Thank you! Your order is o\d+\./)).toBeVisible();
  await expect(page.getByTestId('cart-count')).toHaveText('Cart (0)');
});
