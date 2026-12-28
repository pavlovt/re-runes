// What the resources ask the store, and what they show meanwhile. Not in Hino's test, whose pages ask on the server.
import type { Page } from '@playwright/test';
import { addShirt, cartLink, expect, open, openAsAda, operations, PASSWORD, test } from './page';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const cards = (page: Page) => page.getByRole('main').getByRole('article').getByRole('link');

test('a page of the shop is one request beside the header, and one that was seen is none', async ({ browser }) => {
  const page = await open(await browser.newContext());
  const asked = operations(page);
  await page.goto('/');
  await expect(heading(page, 'Hino Store')).toBeVisible();
  await expect(cards(page).first()).toBeVisible();
  expect(asked.sort()).toEqual(['Home', 'Layout']);

  asked.length = 0;
  await page.getByRole('link', { name: 'All products' }).click();
  await expect(cards(page)).toHaveCount(12);
  expect(asked).toEqual(['Catalogue']);

  await page.goBack();
  await expect(heading(page, 'Hino Store')).toBeVisible();
  await page.goForward();
  await expect(cards(page)).toHaveCount(12);
  expect(asked).toEqual(['Catalogue']);
});

test('the pages of a list by cursor, each a key of its own', async ({ browser }) => {
  const page = await open(await browser.newContext());
  await page.goto('/products?sort=PRICE_UP');
  await expect(cards(page)).toHaveCount(12);
  const first = await cards(page).allInnerTexts();

  const asked = operations(page);
  await page.getByRole('link', { name: 'More', exact: true }).click();
  await expect(page).toHaveURL(/sort=PRICE_UP&after=/);
  await expect.poll(() => cards(page).allInnerTexts()).not.toEqual(first);
  expect(asked).toEqual(['Catalogue']);

  // Both pages were kept.
  await page.goBack();
  await expect.poll(() => cards(page).allInnerTexts()).toEqual(first);
  await page.goForward();
  await page.getByRole('link', { name: 'First page' }).click();
  await expect.poll(() => cards(page).allInnerTexts()).toEqual(first);
  expect(asked).toEqual(['Catalogue']);

  // A filter goes into the address, and the list of another category does not show under this one's name.
  await page.getByRole('checkbox', { name: 'In stock' }).check();
  await page.getByRole('main').getByLabel('Sort').selectOption('PRICE_DOWN');
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page).toHaveURL(/stock=1&sort=PRICE_DOWN$/);
  await page.getByRole('navigation', { name: 'Categories' }).getByRole('link', { name: 'Bags' }).click();
  await expect(heading(page, 'Bags')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'In stock' })).not.toBeChecked();
});

test('the search box suggests a moment after the last key', async ({ browser }) => {
  const page = await open(await browser.newContext());
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const asked = operations(page);
  await page.getByLabel('Search the store').pressSequentially('lamps', { delay: 20 });
  const box = page.getByRole('banner').getByRole('list').filter({ hasText: '(category)' });
  await expect(box.getByRole('link', { name: 'Lamps (category)' })).toBeVisible();
  expect(asked).toEqual(['Suggestions']);

  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);

  await page.getByLabel('Search the store').fill('lamp');
  await box.getByRole('link', { name: 'Lamps (category)' }).click();
  await expect(heading(page, 'Lamps')).toBeVisible();
  await expect(box).toHaveCount(0);
});

test('a part of the home page that failed does not take the others with it', async ({ browser }) => {
  const page = await open(await browser.newContext());
  let failing = true;
  await page.route('**/api/graphql', async (route) => {
    if (!failing || !route.request().postData()!.includes('query Home')) return route.continue();
    const response = await route.fetch();
    const answer = await response.json();
    answer.data.bestRated = null;
    answer.errors = [{ message: 'Internal error', path: ['bestRated'], extensions: { code: 'INTERNAL_SERVER_ERROR', status: 500 } }];
    await route.fulfill({ response, json: answer });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'New in the store' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('A part of this page could not be loaded.');
  await expect(page.getByRole('heading', { name: 'Best rated' })).toHaveCount(0);

  failing = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Best rated' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('what is not there says so', async ({ browser }) => {
  const page = await openAsAda(browser);
  // Null without an error.
  await page.goto('/products/no-such-product');
  await expect(page.getByText('There is no such product')).toBeVisible();
  await page.goto('/categories/no-such-category');
  await expect(page.getByText('There is no such category')).toBeVisible();
  // An error of a field, with `data` beside it.
  await page.goto('/account/orders/00000000-0000-4000-8000-000000000000');
  await expect(heading(page, '404')).toBeVisible();
});

test('a new customer orders and reviews; who signs in next sees none of it', async ({ browser }) => {
  const page = await open(await browser.newContext());
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill('Emmy Noether');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create the account' }).click();
  // The address is taken.
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Email').fill('emmy@example.com');
  await page.getByRole('button', { name: 'Create the account' }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Emmy Noether' })).toBeVisible();

  // The cart, the checkout and the account are asked for before the order, so that each has an old answer.
  await page.getByRole('link', { name: 'Emmy Noether' }).click();
  await expect(page.getByText('No orders to show.')).toBeVisible();
  await page.getByLabel('Search the store').fill('linen shirt');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('main').getByRole('link', { name: 'Linen shirt', exact: true }).click();
  await expect(page.getByText('You can review a product after you have bought it')).toBeVisible();
  await page.getByRole('radio', { name: /Size: S, Colour: Green/ }).check();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(cartLink(page)).toHaveText('Cart (1)');
  await cartLink(page).click();
  await page.getByRole('link', { name: 'Go to checkout' }).click();

  // The store names the field that is wrong.
  await page.getByLabel('Street and number').fill('Main street 1');
  await page.getByLabel('Postcode').fill('91054');
  await page.getByLabel('City').fill('Erlangen');
  await page.getByLabel('Country, two letters').fill('D1');
  await page.getByLabel('Payment token').fill('pays');
  await page.getByRole('button', { name: /^Order and pay/ }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Country, two letters')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('City')).toHaveValue('Erlangen');
  await page.getByLabel('Country, two letters').fill('DE');
  await page.getByRole('button', { name: /^Order and pay/ }).click();
  await expect(page.getByRole('definition').filter({ hasText: /^Paid$/ })).toBeVisible();

  // The product was asked for before it was bought: `viewerCanReview` has changed.
  await page.getByRole('main').getByRole('link', { name: 'Linen shirt' }).click();
  await page.getByLabel('Title').fill('Just right');
  await page.getByRole('region', { name: /^Reviews/ }).getByRole('combobox').last().selectOption('5');
  await page.getByRole('button', { name: 'Send review' }).click();
  await expect(page.getByText('Thank you. Your review is saved.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Just right' })).toBeVisible();
  await expect(page.getByText('only once.')).toBeVisible();

  await page.getByRole('link', { name: 'Emmy Noether' }).click();
  await expect(page.getByRole('main')).toContainText('Erlangen');
  await expect(page.getByRole('row').filter({ hasText: 'Linen shirt' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);
  await expect(page.getByText('Erlangen')).toHaveCount(0);

  await page.getByRole('link', { name: 'Create one' }).click();
  await page.getByLabel('Name').fill('Lise Meitner');
  await page.getByLabel('Email').fill('lise@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create the account' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('main')).toContainText('lise@example.com');
  await expect(page.getByText('No orders to show.')).toBeVisible();
  await expect(page.getByText('Erlangen')).toHaveCount(0);
});

test('the requests of a purchase', async ({ browser }) => {
  const page = await openAsAda(browser);
  const asked = operations(page);
  await addShirt(page, /Size: L, Colour: Red/);
  expect(asked.sort()).toEqual(['AddToCart', 'Layout', 'ProductDetails', 'StockChanged']);

  asked.length = 0;
  await cartLink(page).click();
  await page.getByRole('link', { name: 'Go to checkout' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout', exact: true })).toBeVisible();
  await expect(page.getByText('1 x Linen shirt').first()).toBeVisible();
  // The answer of `AddToCart` was written into the cart, which shows it and asks again behind it.
  expect(asked).toEqual(['CartDetails', 'CheckoutDetails']);

  asked.length = 0;
  await page.getByLabel('Street and number').fill('Vitosha 1');
  await page.getByLabel('Postcode').fill('1000');
  await page.getByLabel('City').fill('Sofia');
  await page.getByLabel('Country, two letters').fill('BG');
  await page.getByLabel('Payment token').fill('pays');
  await page.getByRole('button', { name: /^Order and pay/ }).click();
  await expect(page.getByRole('definition').filter({ hasText: /^Paid$/ })).toBeVisible();
  expect(asked.filter((name) => name !== 'OrderDetails')).toEqual(['Checkout']);
});
