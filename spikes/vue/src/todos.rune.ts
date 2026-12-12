export class Todo {
  done = $state(false);
  text = $state.raw('');
  label = $derived(`${this.done ? '[x]' : '[ ]'} ${this.text}`);
  constructor(text: string) { this.text = text; }
}
export class Counter2 {
  n: number;
  constructor(n: number) { this.n = $state(n); }
  inc() { this.n++; }
}
export const todos = $state<Todo[]>([new Todo('a'), new Todo('b')]);
