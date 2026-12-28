// The shop part of Hino's browser test (integrations/e2e/store.spec.ts), adapted: see "The tests" in the README for what
// differs. The same spec runs against the dev server and a production build.
import { type Page, request } from '@playwright/test';
import { addShirt, admin, cartLink, expect, open, openAsAda, PASSWORD, signIn, test } from './page';

async function orderAndPay(page: Page, token: string) {
  await page.getByLabel('Name').fill('Ada Byron');
  await page.getByLabel('Street and number').fill('Vitosha 1');
  await page.getByLabel('Postcode').fill('1000');
  await page.getByLabel('City').fill('Sofia');
  await page.getByLabel('Country, two letters').fill('BG');
  await page.getByLabel('Payment token').fill(token);
  await page.getByRole('button', { name: /^Order and pay/ }).click();
  await expect(page).toHaveURL(/\/account\/orders\/[^/?]+$/);
  await expect(page.getByRole('heading', { name: /^Order \w+/ })).toBeVisible();
}

/** The state of an order, as its page shows it. A payment has a comma and an amount after the word. */
const stateIs = (page: Page, state: string) =>
  page.getByRole('definition').filter({ hasText: new RegExp(`^${state}$`) });

test('a customer finds a product, buys it, and finds the order in the account', async ({ browser }) => {
  const page = await open(await browser.newContext());
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Search the store').fill('linen shirt');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Search for "linen shirt"' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Linen shirt', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Linen shirt' })).toBeVisible();

  await expect(cartLink(page)).toHaveText('Cart (0)');
  await page.getByRole('radio', { name: /Size: M, Colour: Green/ }).check();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(cartLink(page)).toHaveText('Cart (1)');

  await cartLink(page).click();
  await page.getByRole('link', { name: 'Go to checkout' }).click();
  // A guest is sent to sign in, and from there back to the checkout.
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcheckout$/);
  await signIn(page);
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole('heading', { name: 'Checkout', exact: true })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Linen shirt');

  await orderAndPay(page, 'pays');
  // The faked payment arrives a moment later, and the page asks again until it has.
  await expect(stateIs(page, 'Paid')).toBeVisible();
  await expect(cartLink(page)).toHaveText('Cart (0)');

  const number = (await page.getByRole('heading', { name: /^Order \w+/ }).innerText()).trim();
  await page.getByRole('link', { name: 'Back to your account' }).click();
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: new RegExp(`^${number} of`) }) });
  await expect(row).toContainText('Linen shirt');
  await expect(row).toContainText('Paid');
});

test('a payment fails, and the order is paid again', async ({ browser }) => {
  const page = await openAsAda(browser);
  await addShirt(page, /Size: L, Colour: Green/);
  await page.goto('/checkout');
  await page.waitForLoadState('networkidle');
  await orderAndPay(page, 'fails');
  await expect(stateIs(page, 'Failed, .+')).toBeVisible();
  await expect(stateIs(page, 'Waiting for payment')).toBeVisible();

  // A token that is refused at once: the page says why.
  await page.getByLabel('Payment token').fill('refused');
  await page.getByRole('button', { name: 'Pay again' }).click();
  await expect(page.getByRole('alert')).toContainText('The payment was refused');

  await page.getByLabel('Payment token').fill('pays');
  await page.getByRole('button', { name: 'Pay again' }).click();
  await expect(stateIs(page, 'Paid')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay again' })).toHaveCount(0);
});

test('a voucher changes the total, and a wrong code is refused', async ({ browser }) => {
  const page = await open(await browser.newContext());
  await addShirt(page, /Size: M, Colour: Red/);
  await page.goto('/cart');
  await page.waitForLoadState('networkidle');
  // The last amount of the list of totals. Without its sign and separators it is in cents.
  const total = page.getByRole('definition').last();
  const cents = async () => Number((await total.innerText()).replace(/\D/g, ''));
  const before = await cents();
  expect(before).toBeGreaterThan(0);

  await page.getByLabel('Voucher code').fill('NOPE');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await cents()).toBe(before);

  // Ten percent.
  await page.getByLabel('Voucher code').fill('SPRING');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Voucher SPRING' })).toBeVisible();
  await expect.poll(cents).toBe(before - Math.round(before / 10));
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove the voucher' }).click();
  await expect.poll(cents).toBe(before);
});

test('the stock changes, and the open page shows it', async ({ browser, baseURL }) => {
  // In the seed, every variant of this lamp is sold out.
  const shop = await open(await browser.newContext());
  await shop.goto('/products/leather-lamp');
  await expect(shop.getByText('This product is sold out.')).toBeVisible();
  const blue = shop.getByRole('radio', { name: /Colour: Blue/ });
  await expect(blue).toBeDisabled();

  // The admin has no page here, so the mutation of Hino's admin page is sent by hand.
  const api = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL! } });
  const send = async (query: string, variables: object) => {
    const { data, errors } = await (await api.post('/api/graphql', { data: { query, variables } })).json();
    expect(errors).toBeUndefined();
    return data;
  };
  await send('mutation ($email: String!, $password: String!) { signIn(email: $email, password: $password) { viewer { id } } }', {
    email: admin.email,
    password: PASSWORD,
  });
  await send('mutation ($changes: [StockChange!]!) { changeStock(changes: $changes) { id stock } }', {
    changes: [{ variantId: await blue.inputValue(), by: 3 }],
  });
  await api.dispose();

  // By the subscription, without a reload.
  await expect(shop.getByRole('radio', { name: /Colour: Blue.*Only 3 left/ })).toBeEnabled();
  await expect(shop.getByRole('button', { name: 'Add to cart' })).toBeVisible();
  await expect(shop.getByText('This product is sold out.')).toHaveCount(0);
});

test('the quantity of a line is changed, and the header follows', async ({ browser }) => {
  const page = await open(await browser.newContext());
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Categories' }).getByRole('link', { name: 'Clothes' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Clothes' })).toBeVisible();
  await page.getByLabel('Search the store').fill('linen shirt');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('main').getByRole('link', { name: 'Linen shirt', exact: true }).click();
  await page.getByRole('radio', { name: /Size: S, Colour: Red/ }).check();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(cartLink(page)).toHaveText('Cart (1)');

  await cartLink(page).click();
  const quantity = page.getByRole('spinbutton', { name: /^Quantity of Linen shirt/ });
  await quantity.fill('2');
  await page.getByRole('button', { name: 'Update cart' }).click();
  await expect(cartLink(page)).toHaveText('Cart (2)');
  await expect(quantity).toHaveValue('2');

  await page.getByRole('button', { name: 'Remove Linen shirt' }).click();
  await expect(page.getByText('Your cart is empty.')).toBeVisible();
  await expect(cartLink(page)).toHaveText('Cart (0)');
});
