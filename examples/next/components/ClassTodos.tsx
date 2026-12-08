'use client';

import { memo, useEffect, useRef } from 'react';
import { useFactory } from '@re-runes/react';
import { Todo, todoList } from '@/stores/todo-classes.rune';

// Counts its renders on the element, so that a test can see which rows rendered.
const Row = memo(function Row({ todo }: { todo: Todo }) {
  const element = useRef<HTMLLIElement>(null);
  const renders = useRef(0);
  useEffect(() => {
    element.current!.dataset.renders = String(++renders.current);
  });
  return (
    <li ref={element}>
      <label>
        <input type="checkbox" checked={todo.done} onChange={() => todo.toggle()} />
        {todo.label}
      </label>
    </li>
  );
});

export function ClassTodos() {
  return (
    <>
      <ul>
        {todoList.items.map((todo) => (
          <Row key={todo.text} todo={todo} />
        ))}
      </ul>
      <p data-testid="open">{todoList.remaining} open</p>
      <button onClick={() => todoList.add(`task ${todoList.items.length + 1}`)}>Add a task</button>
    </>
  );
}

/** An instance of the component's own. */
export function Draft() {
  const draft = useFactory(() => new Todo('draft'));
  return <button onClick={() => draft.toggle()}>{draft.label}</button>;
}
