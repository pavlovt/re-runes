import { $effect, $state, untrack } from '@re-runes/angular';

/** Runs `run` when the value of `expression` changes, not when it is first read. Returns a function that stops it. */
export function reaction<T>(expression: () => T, run: (value: T, previous: T) => void): () => void {
  return $effect.root(() => {
    let previous = undefined as T;
    let first = true;
    $effect(() => {
      const value = expression();
      if (first) {
        first = false;
        previous = value;
        return;
      }
      if (Object.is(value, previous)) return;
      const before = previous;
      previous = value;
      untrack(() => run(value, before));
    });
  });
}

export const filters = $state({ query: '', page: 1, size: 20 });

// A new search starts on the first page. A change of `size` does not.
export const stop = reaction(
  () => filters.query,
  () => {
    filters.page = 1;
  },
);
