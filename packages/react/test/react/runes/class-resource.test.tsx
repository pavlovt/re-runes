// A class that holds `resource`s in `$state.raw` fields, as the online shop of docs/classes.md does.
import { act, fireEvent, render, screen } from '@testing-library/react';

import { expect, test } from 'vitest';
import { calls } from '../sources/class-resource.rune';
import { Fresh, Nested, Own, Shared } from '../sources/class-resource';

const text = (id: string) => screen.getByTestId(id).textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

test('a shared instance: the list is fetched once, and a product that was seen shows at once', async () => {
  const { unmount } = render(
    
      <Shared />
    ,
  );
  expect(text('list')).toBe('loading');
  await settle();
  expect(calls.filter((call) => call.kind === 'products')).toHaveLength(1);
  await act(async () => calls[0]!.answer([{ id: 'a', name: 'Apple', price: 2 }, { id: 'b', name: 'Bread', price: 3 }]));
  await settle();
  expect(text('list')).toBe('Apple,Bread');

  fireEvent.click(screen.getByTestId('a'));
  expect(text('details')).toBe('loading');
  const first = calls.at(-1)!;
  expect(first.id).toBe('a');
  await act(async () => first.answer({ id: 'a', name: 'Apple pie', price: 2 }));
  await settle();
  expect(text('details')).toBe('Apple pie');

  fireEvent.click(screen.getByTestId('b'));
  await act(async () => calls.at(-1)!.answer({ id: 'b', name: 'Bread loaf', price: 3 }));
  await settle();
  const requests = calls.length;
  fireEvent.click(screen.getByTestId('a'));
  // The first product is shown in the same render, and is fresh for a minute: no request.
  expect(text('details')).toBe('Apple pie');
  expect(calls).toHaveLength(requests);
  unmount();
});

test('an instance of a component, given what the server had: nothing is fetched', async () => {
  const before = calls.length;
  const { unmount } = render(<Own />);
  expect(text('list')).toBe('Given');
  await settle();
  expect(calls).toHaveLength(before);
  unmount();
});

test('an instance inside another: the list is fetched when a component reads it', async () => {
  const before = calls.filter((call) => call.kind === 'products').length;
  const { unmount } = render(<Nested />);
  expect(text('list')).toBe('loading');
  await settle();
  expect(calls.filter((call) => call.kind === 'products')).toHaveLength(before + 1);
  await act(async () => calls.filter((call) => call.kind === 'products').at(-1)!.answer([{ id: 'a', name: 'Apple', price: 2 }]));
  await settle();
  expect(text('list')).toBe('Apple');
  unmount();
});

test('when the last component that reads it goes, the request that is under way is aborted', async () => {
  const before = calls.length;
  const { unmount } = render(<Fresh />);
  await settle();
  expect(calls).toHaveLength(before + 1);
  const { signal } = calls.at(-1)!;
  expect(signal.aborted).toBe(false);
  unmount();
  await settle();
  expect(signal.aborted).toBe(true);
});
