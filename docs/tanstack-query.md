# TanStack Query

TanStack Query and re-runes do different jobs. TanStack Query keeps data that lives on a server: it fetches, caches, refetches and shares it. Runes keep the state that lives in the browser: what the user typed, which filter is on, what is open. Use them together.

The examples here are taken from the Vite example app, where they are tested in the browser with React Compiler on.

## Setup

Nothing beyond each library's own: `withReRunes` or the bundler plugin, and a `QueryClientProvider`.

```powershell
npm install @tanstack/react-query
```

The examples use this `api.ts`, a stand-in for your server:

```ts file=api.ts
import { QueryClient } from '@tanstack/react-query';

export type Todo = { id: number; title: string; done: boolean };

const get = async <T>(url: string): Promise<T> => (await fetch(url)).json();
const send = async <T>(url: string, body: unknown): Promise<T> =>
  (await fetch(url, { method: 'POST', body: JSON.stringify(body) })).json();

export const fetchTodos = (status: 'all' | 'open') => get<Todo[]>(`/api/todos?status=${status}`);
export const addTodo = (todo: { title: string }) => send<Todo>('/api/todos', todo);
export const renameTodo = (id: number, title: string) => send<Todo>(`/api/todos/${id}`, { title });

export const queryClient = new QueryClient();
```

## A query in a component

Runes become ordinary hooks, so `useQuery` sits beside them. A query key built from `$state` changes when the state does, and TanStack Query fetches for the new key. A `$derived` follows `query.data` like any other value.

```tsx file=todos.tsx
import { useQuery } from '@tanstack/react-query';
import { $derived, $state } from '@re-runes/react';
import { fetchTodos } from './api';

export function Todos() {
  const view = $state({ status: 'all' as 'all' | 'open' });
  const query = useQuery({ queryKey: ['todos', view.status], queryFn: () => fetchTodos(view.status) });
  const open = $derived(query.data?.filter((todo) => !todo.done).length ?? 0);

  return (
    <section>
      <button onClick={() => (view.status = view.status === 'all' ? 'open' : 'all')}>showing {view.status}</button>
      {query.isPending ? <p>loading</p> : <p>{open} open</p>}
      <ul>
        {query.data?.map((todo) => (
          <li key={todo.id}>{todo.title}</li>
        ))}
      </ul>
    </section>
  );
}
```

During render `view` is a [read-only snapshot](what-are-runes.md#the-one-thing-that-differs-most), which is what a query key should be. The `queryFn` runs later, so it reads live state.

## Mutations

Keep the form in `$state` and send the mutation a [`$state.snapshot`](state.md#statesnapshot), a plain copy, as you would to a Server Action. Invalidate the queries when it succeeds.

```tsx file=add-todo.tsx
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { $state } from '@re-runes/react';
import { addTodo } from './api';

export function AddTodo() {
  const draft = $state({ title: '' });
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: addTodo,
    onSuccess: () => {
      draft.title = '';
      return client.invalidateQueries({ queryKey: ['todos'] });
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate($state.snapshot(draft));
      }}
    >
      <input value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button disabled={add.isPending}>Add</button>
    </form>
  );
}
```

## Editing server data

`$state(value)` takes its value once. To edit data from a query, render the editor when the data is there, start its state from it, and give it a `key` so that other data starts it over.

```tsx file=rename.tsx
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { $state } from '@re-runes/react';
import { fetchTodos, renameTodo, type Todo } from './api';

function Rename({ todo }: { todo: Todo }) {
  const draft = $state({ title: todo.title });
  const client = useQueryClient();
  const rename = useMutation({
    mutationFn: () => renameTodo(todo.id, draft.title),
    onSuccess: () => client.invalidateQueries({ queryKey: ['todos'] }),
  });

  return (
    <p>
      <input value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button onClick={() => rename.mutate()}>Rename</button>
    </p>
  );
}

export function First() {
  const query = useQuery({ queryKey: ['todos', 'all'], queryFn: () => fetchTodos('all') });
  const first = query.data?.[0];
  return first ? <Rename key={first.id} todo={first} /> : null;
}
```

Do not mutate `query.data` itself. It belongs to TanStack Query's cache, and changing it in place changes what every other component sees, without a render.

## A query in a rune file

To share a query without calling a hook in each component, put a `QueryObserver` in a [rune file](shared-modules.md). Keep its result in `$state.raw`, so that TanStack Query's objects are kept as they are and not copied into deep state. An `$effect` under [`$effect.root`](effect.md#effectroot) points the observer at a new key when shared state changes.

```ts file=todos-query.rune.ts
import { QueryObserver } from '@tanstack/react-query';
import { $effect, $state } from '@re-runes/react';
import { fetchTodos, queryClient, type Todo } from './api';

export const filter = $state({ status: 'all' as 'all' | 'open' });

const observer = new QueryObserver<Todo[]>(queryClient, {
  queryKey: ['todos', filter.status],
  queryFn: () => fetchTodos('all'),
});

let result = $state.raw(observer.getCurrentResult());
observer.subscribe((next) => {
  result = next;
});

export const todosQuery = {
  get result() {
    return result;
  },
};

export const stop = $effect.root(() => {
  $effect(() => {
    const status = filter.status;
    observer.setOptions({ queryKey: ['todos', status], queryFn: () => fetchTodos(status) });
  });
});
```

Components read it like other shared state, with no hook and no provider:

```tsx file=shared-count.tsx
import { filter, todosQuery } from './todos-query.rune';

export function SharedCount() {
  return (
    <section>
      <button onClick={() => (filter.status = filter.status === 'all' ? 'open' : 'all')}>{filter.status}</button>
      <p>{todosQuery.result.data?.length ?? '…'} todos</p>
    </section>
  );
}
```

The observer uses the same `QueryClient` as the hooks, so it shares their cache: a mutation that invalidates `['todos']` updates it too.

This is for the browser only. On a server, module state is [shared by every request](server-components.md#module-state-is-shared-by-every-request), and TanStack Query needs a `QueryClient` per request. In Next.js, use the hooks in Client Components.

## What to avoid

- Copying `query.data` into `$state` to keep it there. There are then two copies, and the one in state does not follow refetches. Derive from `query.data` instead, or copy it only to edit it.
- Putting a query result in `$state` rather than `$state.raw`. Deep state copies it.
- Mutating `query.data`.
- Passing live state to a mutation that keeps it. Send `$state.snapshot`.
