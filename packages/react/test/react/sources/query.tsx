// Components that read queries made with @re-runes/react/query.
import { $derived, $state, useFactory } from '@re-runes/react';
import { createMutation, createQuery } from '@re-runes/react/query';
import { createAdd, createCounted, createTodo, draft, filter, todos } from './query-store.rune';

export function Todos() {
  const count = $derived(todos.data?.length ?? 0);
  return (
    <section>
      <button onClick={() => (filter.prefix = filter.prefix ? '' : 'b')}>prefix {filter.prefix}</button>
      <p data-testid="todos">{todos.isPending ? 'loading' : `${todos.data?.join(',')} (${count})`}</p>
    </section>
  );
}

export function Add() {
  const add = useFactory(createAdd);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate(draft);
      }}
    >
      <input aria-label="title" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button disabled={add.isPending}>add</button>
      <p data-testid="add">{add.error ? add.error.message : add.status}</p>
    </form>
  );
}

export function Picker() {
  const view = $state({ index: undefined as number | undefined });
  const todo = useFactory(() => createTodo(() => view.index));
  return (
    <button onClick={() => (view.index = (view.index ?? -1) + 1)}>
      pick {todo.fetchStatus} {todo.data ?? '-'}
    </button>
  );
}

/** What the options of a query and of a mutation were, in the handler that changed their state. */
export const seen: { key?: unknown; mutationKey?: unknown } = {};

export function Paged() {
  const view = $state({ page: 1 });
  const query = useFactory(() =>
    createQuery(() => ({ queryKey: ['paged', view.page], queryFn: () => Promise.resolve(view.page) })),
  );
  const mutation = useFactory(() =>
    createMutation(() => ({ mutationKey: ['m', view.page], mutationFn: () => Promise.resolve(1) })),
  );
  return (
    <button
      onClick={() => {
        view.page = 2;
        seen.key = query.observer.options.queryKey;
        seen.mutationKey = mutation.observer.options.mutationKey;
      }}
    >
      go {query.status}
    </button>
  );
}

export function Counted() {
  const view = $state({ n: 1 });
  const query = useFactory(() => createCounted(() => view.n));
  return <button onClick={() => view.n++}>counted {query.data ?? '-'}</button>;
}
