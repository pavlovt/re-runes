// Components that read queries made with @re-runes/react/query.
import { $derived, $state, useFactory } from '@re-runes/react';
import { createAdd, createTodo, draft, filter, todos } from './query-store.rune';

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
