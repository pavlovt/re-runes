import { $derived, $state } from '@re-runes/react';

interface Item {
  name: string;
  price: number;
}

export const cart = $state({
  items: [] as Item[],
  get total(): number {
    return this.items.reduce((sum, item) => sum + item.price, 0);
  },
});

let count = $state(0);
let label: string = $state();
let version = $state.raw({ n: 1 });
const frozen = $state.raw([1, 2]);
const settings: { theme: string } = $state({ theme: 'dark' });

const double = $derived(count * 2);
const names = $derived.by(() => cart.items.map((item) => item.name));

export function getCount(): number {
  return count;
}

export function change(by: number) {
  count = by;
  count += by;
  count ??= by;
  count ||= by;
  count++;
  --count;
  const before = count++;
  const after = --count;
  label = `${label}!`;
  version = { n: version.n + 1 };
  return [before, after, double, names.length, frozen.length, settings.theme];
}

export const totals = {
  get double() {
    return double;
  },
  get names() {
    return names;
  },
};

export const copy = () => $state.snapshot(cart);
export type Count = typeof count;
export { settings };
