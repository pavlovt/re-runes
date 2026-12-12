import { use } from 'react';
import { $state, useFactory } from '@re-runes/react';
import { createList, Todo } from './todo.rune';

export function Todos({ initial, config }: { initial: string[]; config: Promise<number> }) {
  // Calls and constructors run once.
  const todos = $state([new Todo('a')]);
  const list = $state(createList(initial));
  const names = $state.raw(initial.map((name) => name.trim()));
  // Nothing here calls anything.
  const size = $state(initial.length);
  const later = $state(() => createList(initial));
  // A hook has to be called on every render.
  const other = $state(useFactory(createList));
  const limit = $state(use(config));
  return (
    <p>
      {todos.length + list.length + names.length + size + other.length + limit}
      {String(later)}
    </p>
  );
}
