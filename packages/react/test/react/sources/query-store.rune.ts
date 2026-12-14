// Queries and mutations made with @re-runes/react/query, over a fake server.
import { QueryClient } from '@tanstack/react-query';
import { $state } from '@re-runes/react';
import { createMutation, createQuery, setQueryClient } from '@re-runes/react/query';

export const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
setQueryClient(client);

export const server = { todos: ['a', 'b'], fetches: [] as string[] };

export function fetchTodos(prefix: string): Promise<string[]> {
  server.fetches.push(prefix);
  return Promise.resolve(server.todos.filter((todo) => todo.startsWith(prefix)));
}

export const filter = $state({ prefix: '' });

// At module level: shared, and alive as long as the module.
export const todos = createQuery(() => ({
  queryKey: ['todos', filter.prefix],
  queryFn: () => fetchTodos(filter.prefix),
}));

/** One todo, fetched only once `index` gives a number. */
export function createTodo(index: () => number | undefined) {
  return createQuery(() => ({
    queryKey: ['todo', index()],
    queryFn: () => Promise.resolve(server.todos[index()!] ?? 'none'),
    enabled: index() !== undefined,
  }));
}

export const draft = $state({ title: '' });

/** How often the options of the counted queries have been read. */
export const calls = { options: 0 };

export function createCounted(n: () => number) {
  return createQuery(() => {
    calls.options++;
    return { queryKey: ['counted', n()], queryFn: () => Promise.resolve(n()) };
  });
}

/** A key that is state. */
export const keys = $state({ list: ['todos'] });

export function createAddKeyed() {
  return createMutation(() => ({
    mutationFn: (todo: { title: string }) => Promise.resolve(todo),
    invalidates: () => [keys.list],
  }));
}
export const received: unknown[] = [];

export function createAdd() {
  return createMutation(() => ({
    mutationFn: (todo: { title: string }) => {
      received.push(todo);
      if (!todo.title) return Promise.reject(new Error('empty'));
      server.todos.push(todo.title);
      return Promise.resolve(todo);
    },
    invalidates: [['todos']],
    onSuccess: () => {
      draft.title = '';
    },
  }));
}

export async function reset() {
  filter.prefix = '';
  draft.title = '';
  server.todos = ['a', 'b'];
  server.fetches = [];
  received.length = 0;
  calls.options = 0;
  await client.invalidateQueries();
}
