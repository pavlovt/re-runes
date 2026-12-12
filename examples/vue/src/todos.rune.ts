import { $state, $derived } from '@re-runes/vue';

export class Todo {
  done = $state(false);
  text = $state.raw('');
  label = $derived(`${this.done ? '[x]' : '[ ]'} ${this.text}`);
  constructor(text: string) {
    this.text = text;
  }
}

export class Counter {
  n: number;
  constructor(n: number) {
    this.n = $state(n);
  }
  inc() {
    this.n++;
  }
}

export const todos = $state<Todo[]>([new Todo('a'), new Todo('b')]);
