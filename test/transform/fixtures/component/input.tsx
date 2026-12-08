import { useId } from 'react';
import { $derived, $state } from '@re-runes/react';

type Todo = { title: string; done: boolean };

export default function Todos<T extends Todo>({ initial }: { initial: T[] }) {
  const id = useId();
  let draft = $state('');
  let selected = $state<string | null>(null);
  let missing: Todo = $state();
  const todos = $state(initial);
  const page = $state.raw(1) as number;
  const open = $derived(todos.filter((todo) => !todo.done));
  const summary: string = $derived.by(() => `${open.length}/${todos.length}`);

  function add() {
    todos.push({ title: draft, done: false } satisfies Todo as T);
    draft = '';
    selected = id;
  }

  return (
    <form onSubmit={add}>
      <input value={draft} onChange={(e) => (draft = e.target.value)} />
      {open.map((todo) => (
        <label key={todo.title}>
          <input type="checkbox" checked={todo.done} onChange={() => (todo.done = true)} />
          {todo.title}
        </label>
      ))}
      <p data-page={page!}>
        {summary} {selected} {missing?.title} {'ünïcode'}
      </p>
      <button type="button" onClick={() => console.log($state.snapshot(todos), { draft })}>
        Log
      </button>
    </form>
  );
}
