// The shared state of the hand-written fixtures, which the tests change directly,
// behind a path that tells the transform it is shared state.
import { cart, count, profile } from '../fixtures/store';

export { cart, profile };

export const counter = {
  get count() {
    return count.get();
  },
  set count(next: number) {
    count.set(next);
  },
};

export const setCount = (next: number) => void count.set(next);
