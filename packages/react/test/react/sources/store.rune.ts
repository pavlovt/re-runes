// The shared state of the hand-written fixtures, which the tests change directly,
// behind a path that tells the transform it is shared state.
import { cart, count, extra, profile } from '../fixtures/store';

export { cart, profile };

export const counter = {
  get count() {
    return count.get();
  },
  set count(next: number) {
    count.set(next);
  },
};

export const extraCounter = {
  get value() {
    return extra.get();
  },
  set value(next: number) {
    extra.set(next);
  },
};

export const setCount = (next: number) => void count.set(next);
export const setExtra = (next: number) => void extra.set(next);
