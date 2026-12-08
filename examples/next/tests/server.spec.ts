// Server Components, Server Actions and route handlers.
import { expect, test } from './page';

test('a Server Component computes with runes', async ({ page }) => {
  await page.goto('/server');
  await expect(page.getByTestId('local')).toHaveText('2 items for 20');
  await expect(page.getByTestId('factory')).toHaveText('sum 3');
  await expect(page.getByTestId('module')).toHaveText('tally 1, doubled 2');
});

// Plain requests: a browser page would report the errors these ask for.
test('changing module state while rendering on the server is refused', async ({ request }) => {
  for (const writer of ['sync', 'async', 'client']) {
    const response = await request.get(`/guard?${writer}=leak-1`);
    expect(response.status(), writer).toBe(500);
  }
  expect(await (await request.get('/guard')).text()).not.toMatch(/leak-\d/);
});

test('concurrent requests do not see each other', async ({ request }) => {
  const twenty = <T>(make: (i: number) => Promise<T>) =>
    Promise.all(Array.from({ length: 20 }, (_, i) => make(i)));
  const [writes, reads, posts] = await Promise.all([
    twenty((i) => request.get(`/guard?sync=leak-${i}`)),
    twenty(() => request.get('/guard')),
    twenty(() => request.post('/api/guard')),
  ]);
  expect(writes.map((response) => response.status())).toEqual(Array(20).fill(500));
  expect(reads.map((response) => response.status())).toEqual(Array(20).fill(200));
  expect(posts.map((response) => response.status())).toEqual(Array(20).fill(200));
  for (const read of reads) expect(await read.text()).not.toMatch(/leak-\d/);
});

test('a snapshot reaches a Server Action as plain data', async ({ page }) => {
  await page.goto('/actions');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('received')).toHaveText(
    '{"tally":{"count":1,"double":2},"basket":{"items":["kiwi"]}}',
  );
});

test('what a Server Action changes shows in a Server Component', async ({ page }) => {
  await page.goto('/actions');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('saved')).toContainText('melon');
});

test('a context store and a cached store belong to their request', async ({ page, request }) => {
  const responses = await Promise.all(
    Array.from({ length: 20 }, (_, i) => request.get(`/request?name=visitor-${i}.`)),
  );
  for (const [i, response] of responses.entries()) {
    expect(response.status()).toBe(200);
    const names = (await response.text()).match(/visitor-\d+\./g)!;
    expect(new Set(names)).toEqual(new Set([`visitor-${i}.`]));
  }

  await page.goto('/request?name=ada');
  await expect(page.getByTestId('visits')).toHaveText('visits: ada');
  const [first, second] = [0, 1].map((i) => page.getByRole('button').nth(i));
  await first!.click();
  await expect(second!).toHaveText('ada clicked 1');
});
