// The debounce sample of docs/resource.md does what the page says (M62).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { asked } from '../sources/search-box.rune';
import { SearchPage } from '../sources/search-page';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const type = (value: string) =>
  act(async () => void fireEvent.change(screen.getByLabelText('Search'), { target: { value } }));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const list = () => {
  const ul = screen.getByRole('list');
  return [ul.textContent, ul.getAttribute('aria-busy')];
};

test('asks once the user stops typing, and keeps the results until then', async () => {
  const { unmount } = render(<SearchPage />);
  await wait(10);
  expect([list(), asked]).toEqual([['', 'false'], []]);
  for (const text of ['s', 'sh', 'shi']) {
    await type(text);
    await wait(290);
  }
  expect([list(), asked]).toEqual([['', 'true'], []]);
  await wait(20);
  expect([list(), asked]).toEqual([['shi', 'false'], ['shi']]);
  await type('shirt');
  await wait(100);
  expect(list()).toEqual(['shi', 'true']);
  await wait(300);
  expect([list(), asked]).toEqual([['shirt', 'false'], ['shi', 'shirt']]);
  await type('shirts');
  unmount();
  await wait(1000);
  expect(asked).toHaveLength(2);
});
