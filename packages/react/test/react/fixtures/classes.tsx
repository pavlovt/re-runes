import { memo } from 'react';
import { useFactory } from '../../../src/index';
import {
  lazy,
  snapshot,
  useModuleRune,
  useRuneScope,
  useStateRune,
  withRunes,
} from '../../../src/internal';
import { useRenderCount } from '../helpers';
import { list, Todo } from './class-store';

export function reset() {
  list.items = [new Todo('a'), new Todo('b')];
}
export const addOutside = (text: string) => list.add(text);
export const snapshotOfList = () => snapshot(list);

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

function SharedList$() {
  const $$scope = useRuneScope();
  const _list = useModuleRune($$scope, list);
  return (
    <div>
      <ul>
        {_list.get().items.map((todo) => (
          <Row key={todo.text} todo={todo} />
        ))}
      </ul>
      <p data-testid="remaining">{_list.get().remaining}</p>
      <button onClick={() => _list.get().add('c')}>add</button>
    </div>
  );
}
export const SharedList = withRunes(SharedList$);

function Local$({ name }: { name: string }) {
  useRuneScope();
  const todo = useFactory(() => new Todo(name));
  return (
    <button onClick={() => todo.toggle()}>
      {todo.label} {todo.toggles}
    </button>
  );
}
export const Local = withRunes(Local$);

function OwnList$() {
  const $$scope = useRuneScope();
  const todos = useStateRune(
    $$scope,
    lazy(() => [new Todo('x'), new Todo('y')]),
  );
  return (
    <div>
      <ul>
        {todos.get().map((todo) => (
          <Row key={todo.text} todo={todo} />
        ))}
      </ul>
      <button onClick={() => todos.get().push(new Todo('z'))}>more</button>
      <button
        onClick={() =>
          todos.set(
            todos.get().filter((todo) => !todo.done),
          )
        }
      >
        clear
      </button>
    </div>
  );
}
export const OwnList = withRunes(OwnList$);

function CreatesInRender$() {
  useRuneScope();
  const todo = new Todo('bad');
  return <p>{todo.label}</p>;
}
export const CreatesInRender = withRunes(CreatesInRender$);
