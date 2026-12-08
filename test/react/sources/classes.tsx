// The components of fixtures/classes.tsx, written with runes.
import { memo } from 'react';
import { $state, useFactory } from '@re-runes/react';
import { useRenderCount } from '../helpers';
import { list, Todo } from './class-store.rune';

export function reset() {
  list.items = [new Todo('a'), new Todo('b')];
}
export const addOutside = (text: string) => list.add(text);
export const snapshotOfList = () => $state.snapshot(list);

/** Renders again only when its todo changes. */
const Row = memo(function Row({ todo }: { todo: Todo }) {
  useRenderCount(todo.text);
  return (
    <li>
      <button onClick={() => todo.toggle()}>{todo.label}</button>
      <span data-testid={`toggles-${todo.text}`}>{todo.toggles}</span>
    </li>
  );
});

export function SharedList() {
  return (
    <div>
      <ul>
        {list.items.map((todo) => (
          <Row key={todo.text} todo={todo} />
        ))}
      </ul>
      <p data-testid="remaining">{list.remaining}</p>
      <button onClick={() => list.add('c')}>add</button>
    </div>
  );
}

export function Local({ name }: { name: string }) {
  const todo = useFactory(() => new Todo(name));
  return (
    <button onClick={() => todo.toggle()}>
      {todo.label} {todo.toggles}
    </button>
  );
}

export function OwnList() {
  let todos = $state([new Todo('x'), new Todo('y')]);
  return (
    <div>
      <ul>
        {todos.map((todo) => (
          <Row key={todo.text} todo={todo} />
        ))}
      </ul>
      <button onClick={() => todos.push(new Todo('z'))}>more</button>
      <button onClick={() => (todos = todos.filter((todo) => !todo.done))}>clear</button>
    </div>
  );
}

export function CreatesInRender() {
  const todo = new Todo('bad');
  return <p>{todo.label}</p>;
}
