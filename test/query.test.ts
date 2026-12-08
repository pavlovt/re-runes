// @re-runes/react/query on the server: nothing is fetched or kept, and a render
// shows what the client already holds, as the browser will when it hydrates.
import { QueryClient } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { useFactory } from '../src/index';
import { createMutation, createQuery } from '../src/query';

const queryFn = vi.fn(() => Promise.resolve('fetched'));

test('a query at module level fetches nothing on the server', async () => {
  const client = new QueryClient();
  const query = createQuery(() => ({ client, queryKey: ['a'], queryFn }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(queryFn).not.toHaveBeenCalled();
  expect(query.isPending).toBe(true);
  expect(query.fetchStatus).toBe('idle');
  expect(query.observer.hasListeners()).toBe(false);
});

test('a query shows data put in its client before the render', () => {
  const client = new QueryClient();
  client.setQueryData(['a'], 'prefetched');
  function Item() {
    const query = useFactory(() => createQuery(() => ({ client, queryKey: ['a'], queryFn })));
    return createElement('p', null, query.data ?? 'loading');
  }
  expect(renderToString(createElement(Item))).toBe('<p>prefetched</p>');
  expect(queryFn).not.toHaveBeenCalled();
});

test('a mutation can be made on the server', () => {
  const mutation = createMutation(() => ({ client: new QueryClient(), mutationFn: queryFn }));
  expect(mutation.status).toBe('idle');
});

test('without a client it says how to give one', () => {
  expect(() => createQuery(() => ({ queryKey: ['a'], queryFn }))).toThrow(/setQueryClient\(client\)/);
});
