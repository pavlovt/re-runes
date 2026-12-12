// The classes of fixtures/class-store.ts, written with runes.
import { $derived, $state } from '@re-runes/react';

export class Todo {
  done = $state(false);
  text: string;
  // `.by`, because TypeScript reads `$derived(this.text)` as using `text` too early.
  label = $derived.by(() => `${this.text}${this.done ? '+' : '-'}`);
  #toggles = $state(0);

  constructor(text: string) {
    this.text = $state(text);
  }

  get toggles() {
    return this.#toggles;
  }

  toggle() {
    this.done = !this.done;
    this.#toggles++;
  }
}

export class TodoList {
  items = $state<Todo[]>([]);

  get remaining() {
    return this.items.filter((todo) => !todo.done).length;
  }

  add(text: string) {
    this.items.push(new Todo(text));
  }
}

export const list = new TodoList();
