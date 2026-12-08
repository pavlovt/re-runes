import { $state } from '@re-runes/react';

export interface Todo {
  id: number;
  title: string;
  done: boolean;
}

export const todos = $state({
  items: [
    { id: 1, title: 'Write', done: false },
    { id: 2, title: 'Test', done: false },
  ] as Todo[],
});

export function toggle(id: number) {
  const todo = todos.items.find((item) => item.id === id)!;
  todo.done = !todo.done;
}
