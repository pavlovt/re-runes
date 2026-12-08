// Shared state as classes.
import { $derived, $state } from '@re-runes/react';

export class Todo {
  done = $state(false);
  text: string;
  label = $derived.by(() => (this.done ? `${this.text} (done)` : this.text));

  constructor(text: string) {
    this.text = $state(text);
  }

  toggle() {
    this.done = !this.done;
  }
}

export class TodoList {
  items = $state<Todo[]>([]);

  constructor(texts: string[]) {
    for (const text of texts) this.add(text);
  }

  get remaining() {
    return this.items.filter((todo) => !todo.done).length;
  }

  add(text: string) {
    this.items.push(new Todo(text));
  }
}

export const todoList = new TodoList(['write', 'test']);
