import { expect, test, type Page } from '@playwright/test';

// Errors and warnings of the page: none are expected.
function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`);
  });
  return problems;
}

const items = (page: Page) => page.locator('#todos li').allInnerTexts();

test('runes work in components and in rune files', async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto('/');
  await expect(page.locator('#counter')).toHaveText('0 / 0 even');
  await page.click('#counter');
  await expect(page.locator('#counter')).toHaveText('1 / 2 odd');
  await expect(page).toHaveTitle('Count: 1');
  await expect(page.locator('#log')).toHaveText('2');
  await page.click('#reset');
  await expect(page.locator('#counter')).toHaveText('0 / 0 even');

  await page.click('#add');
  await expect(page.locator('#add')).toHaveText('Add 3 (1) added=1');
  await page.click('#pushdirect');
  await expect(page.locator('#add')).toHaveText('Add 4 (2) added=1');
  expect(await page.evaluate(() => (globalThis as any).__cartTotal)).toBe(4);

  expect(await items(page)).toEqual(['[ ] a', '[ ] b']);
  await page.locator('#todos li').first().click();
  await expect(page.locator('#todos li').first()).toHaveText('[x] a');
  await expect(page.locator('#left')).toHaveText('1 left');
  await page.fill('#draft', 'c');
  await page.click('#addtodo');
  expect(await items(page)).toEqual(['[x] a', '[ ] b', '[ ] c']);
  await expect(page.locator('#draft')).toHaveValue('');

  await page.fill('#field', 'hey');
  await expect(page.locator('#name')).toHaveText('hey');
  await expect(page.locator('#shout')).toHaveText('HEY');
  expect(problems).toEqual([]);
});

test('reactive built-ins and values from the browser reach the template', async ({ page }) => {
  const problems = watchConsole(page);
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto('/?tab=three');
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
  await expect(page.locator('#saved')).toHaveText('2');
  expect(problems).toEqual([]);
});

test('listeners go with the component', async ({ page }) => {
  await page.addInitScript(() => {
    const live = new Set<unknown>();
    (globalThis as any).__live = live;
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, fn: any, o?: any) {
      if (this instanceof MediaQueryList) live.add(fn);
      return add.call(this, type, fn, o);
    };
    EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, fn: any, o?: any) {
      if (this instanceof MediaQueryList) live.delete(fn);
      return remove.call(this, type, fn, o);
    };
  });
  await page.goto('/');
  await expect(page.locator('#wide')).toBeVisible();
  const count = () => page.evaluate(() => (globalThis as any).__live.size);
  expect(await count()).toBe(1);
  await page.click('#toggle-browser');
  await expect(page.locator('#wide')).toHaveCount(0);
  expect(await count()).toBe(0);
  await page.click('#toggle-browser');
  await expect(page.locator('#wide')).toBeVisible();
  expect(await count()).toBe(1);
});

test('resource: follows shared state, and keeps an answer per filter', async ({ page }) => {
  const problems = watchConsole(page);
  const fetches = () => page.evaluate(() => (window as any).resourceFetches ?? 0);
  await page.goto('/');
  await expect(page.locator('#res-status')).toHaveText('ready');
  await expect(page.locator('#res-list li')).toHaveText(['Write', 'Test']);
  expect(await fetches()).toBe(1);

  await page.click('#res-filter');
  await expect(page.locator('#res-list li')).toHaveText(['Write']);
  await expect(page.locator('#res-status')).toHaveText('ready');
  expect(await fetches()).toBe(2);

  // Back to the first filter: its list shows from the cache, with no request.
  await page.click('#res-filter');
  await expect(page.locator('#res-list li')).toHaveText(['Write', 'Test']);
  await expect(page.locator('#res-status')).toHaveText('ready');
  expect(await fetches()).toBe(2);

  await page.click('#res-reload');
  await expect.poll(fetches).toBe(3);
  await expect(page.locator('#res-status')).toHaveText('ready');
  expect(problems).toEqual([]);
});
