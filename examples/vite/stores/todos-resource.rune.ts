// Server data as state, without a client or a hook: the key follows shared state.
import { $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';
import { addTodo, fetchTodos, type Todo } from './api';

// What the tests read: how often this resource asked the server.
declare global {
  interface Window {
    resourceFetches?: number;
  }
}

export const filter = $state({ status: 'all' as 'all' | 'open' });

// Answers are kept per filter for five seconds: switching back shows the list at once.
export const todos = resource(
  () => filter.status,
  (status, { signal }) => {
    window.resourceFetches = (window.resourceFetches ?? 0) + 1;
    return fetchTodos(status, signal);
  },
  { staleTime: 5000, name: 'todos' },
);

// A write is a plain async function: show the todo at once, send it, then fetch the lists again.
export async function add(title: string) {
  todos.set([...(todos.current ?? []), { id: -1, title, done: false } satisfies Todo]);
  await addTodo({ title });
  await todos.invalidate();
}
