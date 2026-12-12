import { expect, test, type Page } from '@playwright/test';

// Errors and warnings of the page: none are expected, hydration mismatches included.
function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`);
  });
  return problems;
}

// The server renders the page, so a click before the browser has hydrated it would be lost (see main.ts).
const open = async (page: Page, url = '/') => {
  await page.goto(url);
  await page.waitForSelector('body[data-ready]');
};

const items = (page: Page) => page.locator('#todos li').allInnerTexts();

test('runes work in components, classes, services and rune files', async ({ page }) => {
  const problems = watchConsole(page);
  await open(page);
  await expect(page.locator('#counter')).toHaveText('0 / 0 even');
  await page.click('#counter');
  await expect(page.locator('#counter')).toHaveText('1 / 2 odd');
  await expect(page).toHaveTitle('Count: 1');
  await expect(page.locator('#log')).toHaveText('2');
  await page.click('#reset');
  await expect(page.locator('#counter')).toHaveText('0 / 0 even');

  await expect(page.locator('#class')).toHaveText('5');
  await page.click('#class');
  await expect(page.locator('#class')).toHaveText('6');

  await expect.poll(() => items(page)).toEqual(['[ ] a', '[ ] b']);
  await page.locator('#todos li').first().click();
  await expect(page.locator('#todos li').first()).toHaveText('[x] a');
  await expect(page.locator('#left')).toHaveText('1 left');
  await page.fill('#draft', 'c');
  await page.click('#addtodo');
  await expect.poll(() => items(page)).toEqual(['[x] a', '[ ] b', '[ ] c']);
  await expect(page.locator('#draft')).toHaveValue('');

  await page.click('#add');
  await expect(page.locator('#add')).toHaveText('Add 3 (1) added=1');
  await page.click('#pushdirect');
  await expect(page.locator('#add')).toHaveText('Add 4 (2) added=1');
  expect(await page.evaluate(() => (globalThis as any).__cartTotal)).toBe(4);

  await expect(page.locator('#child')).toHaveText('ABC!');
  await expect(page.locator('#login')).toHaveText('ANON');
  await page.click('#login');
  await expect(page.locator('#login')).toHaveText('BOB');
  expect(problems).toEqual([]);
});

test('reactive built-ins and values from the browser reach the template', async ({ page }) => {
  const problems = watchConsole(page);
  await page.setViewportSize({ width: 1000, height: 600 });
  await open(page, '/?tab=three');
  await expect(page.locator('#wide')).toHaveText('true');
  await expect(page.locator('#width')).toHaveText('1000');
  await page.setViewportSize({ width: 500, height: 600 });
  await expect(page.locator('#wide')).toHaveText('false');
  await expect(page.locator('#width')).toHaveText('500');

  await page.click('#time-add');
  await expect(page.locator('#time')).toHaveText('1001');
  await page.click('#map-add');
  await page.click('#map-add');
  await expect(page.locator('#map')).toHaveText('k0,k1');

  await expect(page.locator('#tab')).toHaveText('three');
  await page.click('#tab-set');
  await expect(page.locator('#tab')).toHaveText('two');
  expect(page.url()).toContain('tab=two');

  await page.click('#saved-add');
  await page.click('#saved-add');
  await expect(page.locator('#saved')).toHaveText('2');
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await expect(page.locator('#saved')).toHaveText('2');
  expect(problems).toEqual([]);
});

// The server renders in both modes (the dev server too), and the guard is the same.
test('the server renders the page, runs no effect, and does not share state between requests', async ({ request }) => {
  const first = await (await request.get('/')).text();
  expect(first).toContain('<button id="counter"');
  expect(first).toMatch(/id="counter"[^>]*>0 \/ 0 even</);
  expect(first).toMatch(/id="left">2 left</);
  expect(first).toMatch(/id="log">0</); // the $effect did not run on the server
  const second = await (await request.get('/')).text();
  expect(second).toMatch(/id="left">2 left</);
});

test('a write to module state while a request renders is refused', async ({ request }) => {
  const response = await request.get('/guard');
  // The render fails (Angular answers with an error status), and the write did not happen.
  expect(response.status()).toBeGreaterThanOrEqual(400);
  expect(await response.text()).not.toContain('3 todos');
  const home = await (await request.get('/')).text();
  expect(home).toMatch(/id="left">2 left</);
});
