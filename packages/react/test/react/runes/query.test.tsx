// @re-runes/react/query: TanStack Query read as state.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { isProxy } from '@re-runes/core';
import { effectRoot } from '@re-runes/core';
import { Add, Counted, Paged, Picker, seen, Todos } from '../sources/query';
import {
  calls,
  client,
  createAddKeyed,
  createCounted,
  draft,
  filter,
  keys,
  received,
  reset,
  server,
  todos,
} from '../sources/query-store.rune';

beforeEach(reset);

const text = (id: string) => screen.getByTestId(id).textContent;

test('a module-level query is read like shared state, with a $derived of its data', async () => {
  render(<Todos />);
  await waitFor(() => expect(text('todos')).toBe('a,b (2)'));
});

test('state read by the options gives the query a new key', async () => {
  render(<Todos />);
  await waitFor(() => expect(text('todos')).toBe('a,b (2)'));
  fireEvent.click(screen.getByRole('button', { name: /prefix/ }));
  await waitFor(() => expect(text('todos')).toBe('b (1)'));
  expect(server.fetches).toContain('b');
  expect(todos.observer.getCurrentQuery().queryKey).toEqual(['todos', 'b']);
});

test('the key is a plain copy of the state in it', () => {
  act(() => void (filter.prefix = 'a'));
  const key = todos.observer.getCurrentQuery().queryKey;
  expect(key).toEqual(['todos', 'a']);
  expect(isProxy(key)).toBe(false);
});

test('a factory query follows local state, and enabled waits for it', async () => {
  const { unmount } = render(<Picker />);
  const button = screen.getByRole('button', { name: /pick/ });
  expect(button.textContent).toBe('pick idle -');
  fireEvent.click(button);
  await waitFor(() => expect(button.textContent).toBe('pick idle a'));
  fireEvent.click(button);
  await waitFor(() => expect(button.textContent).toBe('pick idle b'));
  const query = client.getQueryCache().find({ queryKey: ['todo', 1] })!;
  expect(query.getObserversCount()).toBe(1);
  unmount();
  expect(query.getObserversCount()).toBe(0);
});

test('a mutation gets a plain copy, invalidates, and runs onSuccess', async () => {
  render(
    <>
      <Todos />
      <Add />
    </>,
  );
  await waitFor(() => expect(text('todos')).toBe('a,b (2)'));
  fireEvent.change(screen.getByLabelText('title'), { target: { value: 'c' } });
  fireEvent.submit(screen.getByRole('button', { name: 'add' }));
  await waitFor(() => expect(text('add')).toBe('success'));
  expect(received).toEqual([{ title: 'c' }]);
  expect(isProxy(received[0])).toBe(false);
  expect(draft.title).toBe('');
  // Invalidated before the mutation counts as done.
  expect(text('todos')).toBe('a,b,c (3)');
});

test('a failed mutate shows in error and is not an unhandled rejection', async () => {
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);
  render(<Add />);
  fireEvent.submit(screen.getByRole('button', { name: 'add' }));
  await waitFor(() => expect(text('add')).toBe('empty'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  process.off('unhandledRejection', unhandled);
  expect(unhandled).not.toHaveBeenCalled();
});

test('HTML rendered with cached data is hydrated without a mismatch', async () => {
  client.setQueryData(['todo', undefined], 'cached');
  const errors: unknown[] = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
  const container = document.createElement('div');
  container.innerHTML = renderToString(<Picker />);
  expect(container.textContent).toBe('pick idle cached');
  document.body.append(container);
  const root = await act(async () =>
    hydrateRoot(container, <Picker />, { onRecoverableError: (error) => void errors.push(error) }),
  );
  expect(errors).toEqual([]);
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  client.removeQueries({ queryKey: ['todo'] });
});

test('the options follow state at once, in the handler that changed it', () => {
  render(<Paged />);
  fireEvent.click(screen.getByRole('button', { name: /go/ }));
  expect(seen.key).toEqual(['paged', 2]);
  expect(seen.mutationKey).toEqual(['m', 2]);
});

test('the options are read once when a query starts, and once for each change', async () => {
  const stop = effectRoot(() => void createCounted(() => filter.prefix.length));
  expect(calls.options).toBe(1);
  act(() => void (filter.prefix = 'abc'));
  expect(calls.options).toBe(2);
  stop();
});

test('the options of a query in a component are read once when it mounts', async () => {
  const { unmount } = render(<Counted />);
  expect(calls.options).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /counted/ }));
  expect(calls.options).toBe(2);
  unmount();
});

test('state that changed between creating a query and starting it is used', () => {
  let query!: ReturnType<typeof createCounted>;
  const stop = effectRoot(() => {
    query = createCounted(() => filter.prefix.length);
    filter.prefix = 'abcd';
  });
  expect(query.observer.options.queryKey).toEqual(['counted', 4]);
  stop();
});

test('invalidates gets plain copies of the keys, as the key of a query does', async () => {
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  let mutation!: ReturnType<typeof createAddKeyed>;
  const stop = effectRoot(() => void (mutation = createAddKeyed()));
  await mutation.mutateAsync({ title: 'x' });
  const keysGiven = invalidate.mock.calls.map(([filters]) => filters!.queryKey);
  expect(keysGiven).toEqual([['todos']]);
  expect(isProxy(keysGiven[0])).toBe(false);
  expect(keys.list).toEqual(['todos']);
  invalidate.mockRestore();
  stop();
});
