import { $state, $derived, $effect, $inspect, getAbortSignal, untrack } from '@re-runes/angular';

export class Counter {
  count = $state(0);
  double = $derived(this.count * 2);
  label = $derived.by(() => (this.count % 2 ? 'odd' : 'even'));
  log: string[] = $state([]);
  effects = 0;

  constructor() {
    $effect(() => {
      const n = this.count;
      untrack(() => this.log.push(`seen ${n}`));
      this.effects++;
      return () => this.log.push('cleanup');
    });
  }
  inc() {
    this.count++;
  }
}

export class Todo {
  done = $state(false);
  text = $state.raw('');
  label = $derived(`${this.done ? '[x]' : '[ ]'} ${this.text}`);
  constructor(text: string) {
    this.text = text;
  }
}

export class Plain {
  n: number;
  constructor(n: number) {
    this.n = $state(n);
  }
  inc() {
    this.n++;
  }
}

export const todos = $state<Todo[]>([new Todo('a'), new Todo('b')]);
const left = $derived(todos.filter((t) => !t.done).length);
export const summary = {
  get left() {
    return left;
  },
};

export const cart = $state({
  items: [] as { name: string; price: number }[],
  get total(): number {
    return this.items.reduce((s, i) => s + i.price, 0);
  },
});
let added = $state(0);
export function add(item: { name: string; price: number }) {
  cart.items.push(item);
  added++;
}
export const stats = {
  get added() {
    return added;
  },
};

export function writable() {
  let n = $state(1);
  let d = $derived(n * 10);
  return { read: () => d, set: (v: number) => (d = v), bump: () => n++, n };
}

export function root(log: string[]) {
  const o = $state({ n: 0 });
  const stop = $effect.root(() => {
    $effect(() => {
      log.push(`root ${o.n}`);
      return () => log.push('root cleanup');
    });
    $effect.pre(() => {
      const signal = getAbortSignal();
      o.n;
      signal.addEventListener('abort', () => log.push('abort'));
    });
  });
  return { o, stop };
}

export function inspected(calls: unknown[][]) {
  let n = $state(1);
  const o = $state({ deep: { x: 1 } });
  $inspect(n, o).with((type, ...values) => calls.push([type, ...values]));
  return { bump: () => n++, deep: () => o.deep.x++ };
}

export function snap() {
  const o = $state({ a: [1, { b: 2 }], when: new Date(0) });
  return { live: o, copy: $state.snapshot(o) };
}

export function whereTracking() {
  let n = $state(1);
  const seen = {
    constructor: $effect.tracking(),
    derived: undefined as boolean | undefined,
    untracked: undefined as boolean | undefined,
  };
  const d = $derived.by(() => {
    seen.derived = $effect.tracking();
    seen.untracked = untrack(() => $effect.tracking());
    return n;
  });
  return { seen, read: () => d, handler: () => $effect.tracking() };
}
