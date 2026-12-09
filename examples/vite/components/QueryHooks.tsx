// The end-to-end example of docs/tanstack-query.md: TanStack Query's own hooks,
// with what the user does kept in $state.
import { QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { $derived, $state } from '@re-runes/react';
import { addTodo, queryClient, renameTodo, todoQuery, todosQuery, type Todo } from '@/stores/api';

function TodoApp() {
  const view = $state({ status: 'all' as 'all' | 'open', search: '', selected: undefined as number | undefined });
  const todos = useQuery(todosQuery(view.status));
  const shown = $derived(
    todos.data?.filter((todo) => todo.title.toLowerCase().includes(view.search.toLowerCase())) ?? [],
  );

  return (
    <section>
      <button onClick={() => (view.status = view.status === 'all' ? 'open' : 'all')}>showing {view.status}</button>
      <input aria-label="Search" value={view.search} onChange={(event) => (view.search = event.target.value)} />
      {todos.isPending && <p>loading</p>}
      {todos.error && <p>{todos.error.message}</p>}
      <ul>
        {shown.map((todo) => (
          <li key={todo.id}>
            <button onClick={() => (view.selected = todo.id)}>{todo.title}</button>
          </li>
        ))}
      </ul>
      <NewTodo />
      <TodoDetails id={view.selected} />
    </section>
  );
}

function NewTodo() {
  const draft = $state({ title: '' });
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: addTodo,
    onSuccess: () => {
      draft.title = '';
      return queryClient.invalidateQueries({ queryKey: ['todos'] });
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
      {add.error && <p>{add.error.message}</p>}
      {add.variables && <p>last added: {add.variables.title}</p>}
    </form>
  );
}

function TodoDetails({ id }: { id: number | undefined }) {
  const todo = useQuery({ ...todoQuery(id!), enabled: id !== undefined });

  if (id === undefined) return <p>Pick a todo</p>;
  if (!todo.data) return <p>loading</p>;
  return <Rename key={todo.data.id} todo={todo.data} />;
}

function Rename({ todo }: { todo: Todo }) {
  const draft = $state({ title: todo.title });
  const queryClient = useQueryClient();
  const rename = useMutation({
    mutationFn: (title: string) => renameTodo(todo.id, title),
    onSuccess: (saved) => {
      queryClient.setQueryData(todoQuery(saved.id).queryKey, saved);
      return queryClient.invalidateQueries({ queryKey: ['todos'] });
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        rename.mutate(draft.title);
      }}
    >
      <input aria-label="Title" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <button disabled={rename.isPending || draft.title === todo.title}>Save</button>
    </form>
  );
}

export function QueryHooks() {
  return (
    <QueryClientProvider client={queryClient}>
      <TodoApp />
    </QueryClientProvider>
  );
}
