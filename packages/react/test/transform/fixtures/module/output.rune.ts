import { updatePre as $$updatePre, update as $$update, snapshot as $$snapshot, proxy as $$proxy, state as $$state, raw as $$raw, computed as $$computed, moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from "@re-runes/react/internal";
$$moduleStart();
interface Item {
  name: string;
  price: number;
}
export const cart = $$proxy({
  items: [] as Item[],
  get total(): number {
    return this.items.reduce((sum, item) => sum + item.price, 0);
  }
});
const count = $$state(0);
const label = $$state<string | undefined>(undefined);
const version = $$raw({
  n: 1
});
const frozen = [1, 2];
const settings: {
  theme: string;
} = $$proxy({
  theme: 'dark'
});
const double = $$computed(() => count.get() * 2);
const names = $$computed(() => cart.items.map(item => item.name));
export function getCount(): number {
  return count.get();
}
export function change(by: number) {
  count.set(by);
  count.set(count.get() + by);
  count.get() ?? count.set(by);
  count.get() || count.set(by);
  $$update(count, 1);
  $$updatePre(count, -1);
  const before = $$update(count, 1);
  const after = $$updatePre(count, -1);
  label.set(`${label.get()}!`);
  version.set({
    n: version.get().n + 1
  });
  return [before, after, double.get(), names.get().length, frozen.length, settings.theme];
}
export const totals = {
  get double() {
    return double.get();
  },
  get names() {
    return names.get();
  }
};
export const copy = () => $$snapshot(cart);
export type Count = typeof count;
export { settings };
$$moduleEnd();
