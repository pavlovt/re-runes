import { $derived, $effect, $state } from '@re-runes/angular';

let count = $state(0);
const items = $state<{ name: string; qty: number }[]>([]);
const total = $derived(items.reduce((sum, item) => sum + item.qty, 0) + count);

export class Counter {
  n = $state(1);
  double = $derived(this.n * 2);
  #calls = $state(0);
  inc(): number {
    this.n++;
    return ++this.#calls;
  }
}

export const store = {
  get count() {
    return count;
  },
  get total() {
    return total;
  },
  items,
  inc() {
    count++;
  },
  add(name: string) {
    items.push({ name, qty: 1 });
  },
  raise(name: string) {
    const item = items.find((one) => one.name === name);
    if (item) item.qty++;
  },
};

export function watch(log: number[]): () => void {
  return $effect.root(() => {
    $effect(() => {
      log.push(total);
    });
  });
}
