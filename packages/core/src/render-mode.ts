// What decides whether a read returns state or a snapshot of it: whether a component renders,
// and the computed that is made to read snapshots.

import { type Signal, currentObserver } from './graph';
import { inModule } from './guard';

let renderCheck: () => boolean = () => false;
/** Whether a component renders, which module code that makes state is not part of. */
export const rendering = () => !inModule() && renderCheck();
let forcedFor: object | null = null;

/** Lets the React layer say whether a component is rendering. */
export function setRenderCheck(check: () => boolean): void {
  renderCheck = check;
}

/** What a read of state names: a key of an object, or the signal of a class field. */
export type ReadKey = PropertyKey | Signal<unknown>;

// In development, told of each read of live state while a component renders, so
// that it can warn about one that the component does not follow.
export let readHook: ((owner: object, key: ReadKey) => void) | null = null;

export function setReadHook(hook: typeof readHook): void {
  readHook = hook;
}

/** Whether reads should return frozen snapshots instead of live state. */
export function snapshotMode(): boolean {
  // A derived or an effect reads live state even if it first runs during a
  // render: what it keeps is used outside that render too.
  const observer = currentObserver();
  return observer ? observer === forcedFor : rendering();
}

/** Makes the running computed, and only it, read snapshots. */
export function withSnapshots<T>(fn: () => T): T {
  const previous = forcedFor;
  forcedFor = currentObserver();
  try {
    return fn();
  } finally {
    forcedFor = previous;
  }
}
