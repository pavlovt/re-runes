import { state as $$state, proxy as $$proxy, computed as $$computed, assertNotRendering as $$assertNotRendering, moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from "@re-runes/react/internal";
$$moduleStart();
export function createCounter(start = 0) {
  $$assertNotRendering("createCounter");
  const count = $$state(start);
  const history = $$proxy<number[]>([]);
  const double = $$computed(() => count.get() * 2);
  return {
    get count() {
      return count.get();
    },
    get double() {
      return double.get();
    },
    history,
    increment() {
      history.push(count.get());
      count.set(count.get() + 1);
    }
  };
}
export const createList = (names: string[]) => {
  $$assertNotRendering("createList");
  const list = $$proxy(names);
  return list;
};
export const shared = createCounter(1);
$$moduleEnd();
