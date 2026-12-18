import { $state } from '@re-runes/react';
import { add, filter, todos } from '@/stores/todos-resource.rune';

export function Resource() {
  const draft = $state({ title: '' });

  if (todos.loading && !todos.current) return <p data-testid="status">loading</p>;
  return (
    <section>
      <button onClick={() => (filter.status = filter.status === 'all' ? 'open' : 'all')}>showing {filter.status}</button>
      <button onClick={() => todos.refetch()}>Reload</button>
      <p data-testid="status">{todos.loading ? 'loading' : todos.error ? 'failed' : 'ready'}</p>
      <ul data-testid="todos">
        {todos.current?.map((todo) => (
          <li key={todo.id}>{todo.title}</li>
        ))}
      </ul>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void add(draft.title);
          draft.title = '';
        }}
      >
        <input aria-label="New todo" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
        <button>Add</button>
      </form>
    </section>
  );
}
