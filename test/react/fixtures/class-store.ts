// Classes with rune fields, written as the transform writes them.
import { derivedField, field, update } from '../../../src/internal';

export class Todo {
  #done = field(this, 'done', false);
  get done() {
    return this.#done.get();
  }
  set done(value) {
    this.#done.set(value);
  }
  #text;
  get text() {
    return this.#text.get();
  }
  set text(value) {
    this.#text.set(value);
  }
  #label = derivedField(this, 'label', () => `${this.text}${this.done ? '+' : '-'}`);
  get label() {
    return this.#label.get();
  }
  #toggles = field(this, '#toggles', 0);
  get toggles() {
    return this.#toggles.get();
  }
  constructor(text: string) {
    this.#text = field(this, 'text', text);
  }
  toggle() {
    this.done = !this.done;
    update(this.#toggles, 1);
  }
}

export class TodoList {
  #items = field(this, 'items', [] as Todo[]);
  get items() {
    return this.#items.get();
  }
  set items(value) {
    this.#items.set(value);
  }
  get remaining() {
    return this.items.filter((todo) => !todo.done).length;
  }
  add(text: string) {
    this.items.push(new Todo(text));
  }
}

export const list = new TodoList();
