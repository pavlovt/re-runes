'use client';

import { memo, useEffect, useRef } from 'react';
import { type Todo, todos, toggle } from '@/stores/todos.rune';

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
        <input type="checkbox" checked={todo.done} onChange={() => toggle(todo.id)} />
        {todo.title}
      </label>
    </li>
  );
});

export function TodoList() {
  return (
    <ul>
      {todos.items.map((todo) => (
        <Row key={todo.id} todo={todo} />
      ))}
    </ul>
  );
}
