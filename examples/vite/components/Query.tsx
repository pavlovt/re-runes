import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { $derived, $state, useFactory } from '@re-runes/react';
import { createMutation, createQuery } from '@re-runes/react/query';
import { addTodo, fetchTodos, queryClient, renameTodo, todosQuery, type Todo } from '@/stores/api';
import { filter, todos } from '@/stores/todos-query.rune';

// TanStack Query's own hook, with a key from $state and a $derived from its data.
function Todos() {
  const view = $state({ status: 'all' as 'all' | 'open' });
  const query = useQuery({ queryKey: ['todos', view.status], queryFn: () => fetchTodos(view.status) });
  const open = $derived(query.data?.filter((todo) => !todo.done).length ?? 0);

  return (
    <section data-testid="todos">
      <button onClick={() => (view.status = view.status === 'all' ? 'open' : 'all')}>showing {view.status}</button>
      {query.isPending ? <p>loading</p> : <p data-testid="open">{open} open</p>}
      <ul>
        {query.data?.map((todo) => (
          <li key={todo.id}>{todo.title}</li>
        ))}
      </ul>
    </section>
  );
}

// A mutation of one component: it gets the draft as it is, and invalidates the todos.
function AddTodo() {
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
      <input aria-label="New todo" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button disabled={add.isPending}>Add</button>
    </form>
  );
}

// An editable copy of server data: state starts from the data, and `key` starts it over.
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
      <input aria-label="Title" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button onClick={() => rename.mutate()}>Rename</button>
    </p>
  );
}

function First() {
  const all = useFactory(() => createQuery(() => todosQuery('all')));
  const first = all.data?.[0];
  return first ? <Rename key={first.id} todo={first} /> : null;
}

// The shared query: no hook, read like any shared state.
function SharedCount() {
  return (
    <section data-testid="shared">
      <button onClick={() => (filter.status = filter.status === 'all' ? 'open' : 'all')}>shared {filter.status}</button>
      <p data-testid="shared-count">{todos.data?.length ?? '…'} todos</p>
    </section>
  );
}

export function Query() {
  return (
    <QueryClientProvider client={queryClient}>
      <Todos />
      <AddTodo />
      <First />
      <SharedCount />
    </QueryClientProvider>
  );
}
