import { ref as $$ref, reactive as $$reactive, computed as $$computed, effectRoot as $$effectRoot, effect as $$effect, moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from '@re-runes/angular/internal'; $$moduleStart(); 

const count = $$ref(0);
const items = $$reactive<{ name: string; qty: number }[]>([]);
const total = $$computed(() => (items.reduce((sum, item) => sum + item.qty, 0) + count.value));

export class Counter {
  #n = $$ref(1); get n() { return this.#n.value; } set n(v) { this.#n.value = v; }
  #double = $$computed(() => (this.n * 2)); get double() { return this.#double.value; }
  #calls = $$ref(0);
  inc(): number {
    this.n++;
    return ++this.#calls.value;
  }
}

export const store = {
  get count() {
    return count.value;
  },
  get total() {
    return total.value;
  },
  items,
  inc() {
    count.value++;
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
  return $$effectRoot(() => {
    $$effect(() => {
      log.push(total.value);
    });
  });
}

;$$moduleEnd();
