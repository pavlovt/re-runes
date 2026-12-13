import { useStateRune, lazy as $$lazy, useRawRune, useRuneScope, withRunes as $$withRunes } from "@re-runes/react/internal";
import { use } from 'react';
import { useFactory } from '@re-runes/react';
import { createList, Todo } from './todo.rune';
const useTodos$ = Todos$;
export const Todos = $$withRunes(function Todos($$arg0: {
  initial: string[];
  config: Promise<number>;
}) {
  return useTodos$($$arg0);
});
function Todos$({
  initial,
  config
}: {
  initial: string[];
  config: Promise<number>;
}) {
  const $$scope = useRuneScope();
  // Calls and constructors run once.
  const todos = useStateRune($$scope, $$lazy(() => [new Todo('a')]));
  const list = useStateRune($$scope, $$lazy(() => createList(initial)));
  const names = useRawRune($$scope, $$lazy(() => initial.map(name => name.trim())));
  // Nothing here calls anything.
  const size = useStateRune($$scope, initial.length);
  const later = useStateRune($$scope, () => createList(initial));
  // A hook has to be called on every render.
  const other = useStateRune($$scope, useFactory(createList));
  const limit = useStateRune($$scope, use(config));
  return <p>
      {todos.get().length + list.get().length + names.get().length + size.get() + other.get().length + limit.get()}
      {String(later.get())}
    </p>;
}
