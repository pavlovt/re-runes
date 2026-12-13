import { snapshot as $$snapshot, useStateRune, useRawRune, useDerivedRune, useRuneScope, withRunes as $$withRunes } from "@re-runes/react/internal";
import { useId } from 'react';
const useTodos$ = Todos$;
const Todos = $$withRunes(function Todos<T extends Todo>($$arg0: {
  initial: T[];
}) {
  return useTodos$<T>($$arg0);
});
type Todo = {
  title: string;
  done: boolean;
};
function Todos$<T extends Todo>({
  initial
}: {
  initial: T[];
}) {
  const $$scope = useRuneScope();
  const id = useId();
  const draft = useStateRune($$scope, '');
  const selected = useStateRune<string | null>($$scope, null);
  const missing = useStateRune<Todo | undefined>($$scope, undefined);
  const todos = useStateRune($$scope, initial);
  const page = useRawRune($$scope, 1 as number);
  const open = useDerivedRune($$scope, () => todos.get().filter(todo => !todo.done), []);
  const summary = useDerivedRune<string>($$scope, () => `${open.get().length}/${todos.get().length}`, []);
  function add() {
    todos.get().push({
      title: draft.get(),
      done: false
    } satisfies Todo as T);
    draft.set('');
    selected.set(id);
  }
  return <form onSubmit={add}>
      <input value={draft.get()} onChange={e => draft.set(e.target.value)} />
      {open.get().map(todo => <label key={todo.title}>
          <input type="checkbox" checked={todo.done} onChange={() => todo.done = true} />
          {todo.title}
        </label>)}
      <p data-page={page.get()!}>
        {summary.get()} {selected.get()} {missing.get()?.title} {'ünïcode'}
      </p>
      <button type="button" onClick={() => console.log($$snapshot(todos.get()), {
      draft: draft.get()
    })}>
        Log
      </button>
    </form>;
}
export default Todos;
