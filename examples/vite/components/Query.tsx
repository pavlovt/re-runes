import { QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { $derived, $state } from '@re-runes/react';
import { addTodo, fetchTodos, queryClient, renameTodo, type Todo } from '@/stores/api';
import { filter, todosQuery } from '@/stores/todos-query.rune';

// useQuery with a key from $state, and a $derived from its data.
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

// useMutation with a draft in $state.
function AddTodo() {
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
      <input aria-label="New todo" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button disabled={add.isPending}>Add</button>
    </form>
  );
}

// An editable copy of server data: state starts from the data, and `key` starts it over.
function Rename({ todo }: { todo: Todo }) {
  const draft = $state({ title: todo.title });
  const client = useQueryClient();
  const rename = useMutation({
    mutationFn: () => renameTodo(todo.id, draft.title),
    onSuccess: () => client.invalidateQueries({ queryKey: ['todos'] }),
  });

  return (
    <p>
      <input aria-label="Title" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button onClick={() => rename.mutate()}>Rename</button>
    </p>
  );
}

function First() {
  const query = useQuery({ queryKey: ['todos', 'all'], queryFn: () => fetchTodos('all') });
  const first = query.data?.[0];
  return first ? <Rename key={first.id} todo={first} /> : null;
}

// The shared observer: no hook, read like any shared state.
function SharedCount() {
  return (
    <section data-testid="shared">
      <button onClick={() => (filter.status = filter.status === 'all' ? 'open' : 'all')}>shared {filter.status}</button>
      <p data-testid="shared-count">{todosQuery.result.data?.length ?? '…'} todos</p>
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
