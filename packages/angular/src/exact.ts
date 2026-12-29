// What an assigned `$derived` reads, told apart from the rest of the same object. Angular follows
// one signal for a whole object of state; core knows what was read of it by key.

import { getActiveConsumer } from '@angular/core/primitives/signals';
import { untrack } from '@re-runes/core';

/** The run that is going on: Angular's consumer of it, and the signals of whole objects that it met. */
let exact: { consumer: unknown; whole: Set<() => unknown> } | undefined;

export const isExact = (): boolean => exact !== undefined;

/** Runs `fn`, whose reads core notes, for the consumer that is running; `whole` gets the signals that it met. */
export function exactly<T>(whole: Set<() => unknown>, fn: () => T): T {
  const outer = exact;
  exact = { consumer: getActiveConsumer(), whole };
  try {
    return fn();
  } finally {
    exact = outer;
  }
}

/**
 * Follows `version`, which changes with anything of an object, for a read of a part of it. False
 * if the read is not one of the run: it is another consumer's, or is not followed.
 */
export function followWhole(version: () => unknown): boolean {
  if (exact && getActiveConsumer() === exact.consumer) {
    exact.whole.add(version);
    return true;
  }
  version();
  return !exact;
}

/** A read of an object of state, which core notes only for the run. */
export const part = <T>(version: () => unknown, read: () => T): T => (followWhole(version) ? read() : untrack(read));
