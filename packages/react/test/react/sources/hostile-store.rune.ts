// State for the hostile matrix (runes/hostile.test.tsx): one value that every kind of reader follows.
import { $derived, $state } from '@re-runes/react';
import { persisted } from '@re-runes/react/reactivity';

export const shared = $state({ n: 0 });

const doubled = $derived(shared.n * 2);

export const view = {
  get doubled() {
    return doubled;
  },
};

/** What each kind of reader shows for a value of `n`. */
export const shows = {
  module: (n: number) => n,
  derived: (n: number) => n * 2,
  localDerived: (n: number) => n + 100,
  effect: (n: number) => n,
} as const;

export const theme = persisted('hostile-theme', 'light');

export function reset() {
  shared.n = 0;
}
