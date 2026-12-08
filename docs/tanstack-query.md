# TanStack Query

TanStack Query and re-runes do different jobs. TanStack Query keeps data that lives on a server: it fetches, caches, refetches and shares it. Runes keep the state that lives in the browser: what the user typed, which filter is on, what is open. Use them together.

`@re-runes/react/query` joins them. A query or a mutation takes its options as a function: when state that the function reads changes, the query follows it, with a new key, `enabled` or anything else. Its result is read like any other state, in a component, a `$derived` or an `$effect`, with no hook. Everything else is TanStack Query's own: the cache, the options, the devtools.

The examples here are taken from the Vite example app, where they are tested in the browser with React Compiler on.

## Setup

```powershell
npm install @tanstack/react-query
```

Tell re-runes which `QueryClient` to use. The examples use this `api.ts`, a stand-in for your server. `queryOptions` is TanStack Query's own: it keeps a key and its fetch together, so they are written once.

```ts file=api.ts
import { QueryClient, queryOptions } from '@tanstack/react-query';
import { setQueryClient } from '@re-runes/react/query';

export type Todo = { id: number; title: string; done: boolean };

const get = async <T>(url: string): Promise<T> => (await fetch(url)).json();
const send = async <T>(url: string, body: unknown): Promise<T> =>
  (await fetch(url, { method: 'POST', body: JSON.stringify(body) })).json();

export const fetchTodos = (status: 'all' | 'open') => get<Todo[]>(`/api/todos?status=${status}`);
export const addTodo = (todo: { title: string }) => send<Todo>('/api/todos', todo);
export const renameTodo = (id: number, title: string) => send<Todo>(`/api/todos/${id}`, { title });

export const todosQuery = (status: 'all' | 'open') =>
  queryOptions({ queryKey: ['todos', status], queryFn: () => fetchTodos(status) });

export const queryClient = new QueryClient();
setQueryClient(queryClient);
```

Give the same client to a `QueryClientProvider` if you also use TanStack Query's hooks or devtools. The queries here do not need it. A query or mutation can name another client with a `client` option.

## A shared query

In a [rune file](shared-modules.md), a query is shared by every component that reads it. Its options read `filter.status`, so changing the filter fetches for the new key.

```ts file=todos.rune.ts
import { $state } from '@re-runes/react';
import { createQuery } from '@re-runes/react/query';
import { todosQuery } from './api';

export const filter = $state({ status: 'all' as 'all' | 'open' });

export const todos = createQuery(() => todosQuery(filter.status));
```

The result has the fields of TanStack Query's result: `data`, `isPending`, `error`, `refetch` and the rest. A `$derived` follows them like any other state.

```tsx file=todo-list.tsx
import { $derived } from '@re-runes/react';
import { filter, todos } from './todos.rune';

export function TodoList() {
  const open = $derived(todos.data?.filter((todo) => !todo.done).length ?? 0);

  return (
    <section>
      <button onClick={() => (filter.status = filter.status === 'all' ? 'open' : 'all')}>showing {filter.status}</button>
      {todos.isPending ? <p>loading</p> : <p>{open} open</p>}
      <ul>
        {todos.data?.map((todo) => (
          <li key={todo.id}>{todo.title}</li>
        ))}
      </ul>
    </section>
  );
}
```

A query made at module level lives as long as the module: it keeps its data fresh, also while no component shows it.

## A query of one component

Create it with [`useFactory`](shared-modules.md#usefactory). Its options can read the component's own `$state`, and it stops when the component unmounts. `enabled` waits for state the same way a key follows it.

```tsx file=todo-picker.tsx
import { $state, useFactory } from '@re-runes/react';
import { createQuery } from '@re-runes/react/query';
import { fetchTodos } from './api';

export function TodoPicker() {
  const view = $state({ status: undefined as 'all' | 'open' | undefined });
  const todos = useFactory(() =>
    createQuery(() => ({
      queryKey: ['todos', view.status],
      queryFn: () => fetchTodos(view.status!),
      enabled: view.status !== undefined,
    })),
  );

  return (
    <section>
      <button onClick={() => (view.status = 'open')}>show open</button>
      <p>{todos.data?.length ?? 'pick one'}</p>
    </section>
  );
}
```

The same goes for a factory in a rune file that creates a query along with its own state: call it with `useFactory`, or at module level to share it. The [ESLint plugin](eslint.md) reports `createQuery` called straight in a component body, which would make a new query on every render.

## Mutations

`createMutation` takes its options as a function too. `invalidates` lists the keys of the queries to fetch again when it succeeds; the mutation is pending until they are fetched. `mutate` sends a plain copy of what it is given, so the form's `$state` can be passed as it is.

```tsx file=add-todo.tsx
import { $state, useFactory } from '@re-runes/react';
import { createMutation } from '@re-runes/react/query';
import { addTodo } from './api';

export function AddTodo() {
  const draft = $state({ title: '' });
  const add = useFactory(() =>
    createMutation(() => ({
      mutationFn: addTodo,
      invalidates: [['todos']],
      onSuccess: () => {
        draft.title = '';
      },
    })),
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate(draft);
      }}
    >
      <input value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button disabled={add.isPending}>Add</button>
      {add.error && <p>{add.error.message}</p>}
    </form>
  );
}
```

`invalidates` can also be a function of the result and the variables, such as `(todo) => [['todos'], ['todo', todo.id]]`. A failed `mutate` shows in `error`; `mutateAsync` gives a promise that rejects instead.

## Editing server data

`$state(value)` takes its value once. To edit data from a query, render the editor when the data is there, start its state from it, and give it a `key` so that other data starts it over.

```tsx file=rename.tsx
import { $state, useFactory } from '@re-runes/react';
import { createMutation, createQuery } from '@re-runes/react/query';
import { renameTodo, todosQuery, type Todo } from './api';

function Rename({ todo }: { todo: Todo }) {
  const draft = $state({ title: todo.title });
  const rename = useFactory(() =>
    createMutation(() => ({
      mutationFn: () => renameTodo(todo.id, draft.title),
      invalidates: [['todos']],
    })),
  );

  return (
    <p>
      <input value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button onClick={() => rename.mutate()}>Rename</button>
    </p>
  );
}

export function First() {
  const todos = useFactory(() => createQuery(() => todosQuery('all')));
  const first = todos.data?.[0];
  return first ? <Rename key={first.id} todo={first} /> : null;
}
```

Do not mutate `data` itself. It belongs to TanStack Query's cache, and changing it in place changes what every other component sees, without a render.

## TanStack Query's hooks

The hooks work beside runes too, as in any React app, under a `QueryClientProvider`. A key built from `$state` changes when the state does. During render `view` is a [read-only snapshot](what-are-runes.md#the-one-thing-that-differs-most), which is what a key should be; the `queryFn` runs later, so it reads live state.

```tsx file=todos.tsx
import { useQuery } from '@tanstack/react-query';
import { $derived, $state } from '@re-runes/react';
import { fetchTodos } from './api';

export function Todos() {
  const view = $state({ status: 'all' as 'all' | 'open' });
  const query = useQuery({ queryKey: ['todos', view.status], queryFn: () => fetchTodos(view.status) });
  const open = $derived(query.data?.filter((todo) => !todo.done).length ?? 0);

  return (
    <button onClick={() => (view.status = view.status === 'all' ? 'open' : 'all')}>
      {query.isPending ? 'loading' : `${open} open`}
    </button>
  );
}
```

Use the hooks where a component's own query is all you need. Use `createQuery` when a query is shared, follows state outside the component, or is read in a `$derived` or `$effect` of a rune file.

## Server rendering

On the server a query fetches nothing and keeps nothing: it shows what its client already holds when it is created, and the browser takes over from there. The browser has to show the same thing when it hydrates.

In a Client Component of Next.js, give each query the request's client, the one the `QueryClientProvider` has, and prefetch on the server as TanStack Query's guide on server rendering says. A query created with `useFactory` then shows the prefetched data on the server and in the browser alike.

```tsx file=server-todos.tsx
'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useFactory } from '@re-runes/react';
import { createQuery } from '@re-runes/react/query';
import { todosQuery } from './api';

export function ServerTodos() {
  const client = useQueryClient();
  const todos = useFactory(() => createQuery(() => ({ ...todosQuery('all'), client })));
  return <p>{todos.data?.length ?? 'loading'} todos</p>;
}
```

A query at module level is shared by every request on the server, as all [module state](server-components.md#module-state-is-shared-by-every-request) is. It renders its loading state there, so do not hydrate its data into the browser's client, or the first render in the browser differs. Module-level queries suit apps that render in the browser, such as the Vite example.

## Staying close to TanStack Query

The wrapper is thin on purpose, so that TanStack Query can change without breaking it:

- Options go to TanStack Query as they are, apart from `client`, `invalidates`, and a key that holds `$state`, which gets a plain copy. Options that TanStack Query adds work at once, with its own types.
- The result's fields are taken from the result itself, not from a list, so new fields are there too. The whole result is `result`, and what it is built on is `observer`: a `QueryObserver` or `MutationObserver`, for anything the wrapper does not cover.
- It uses only what TanStack Query's own adapters for other frameworks use: the observers, and `invalidateQueries`. It is tested against the oldest version it supports, 5.1, and the newest.

## What to avoid

- Copying `data` into `$state` to keep it there. There are then two copies, and the one in state does not follow refetches. Derive from `data` instead, or copy it only to edit it.
- Keeping a TanStack Query result of your own in `$state` rather than `$state.raw`. Deep state copies it.
- Mutating `data`.
- Passing live state to TanStack Query's own `useMutation`, which keeps it. Send `$state.snapshot`, or use `createMutation`, which does.
