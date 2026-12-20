// Shows state in the Redux DevTools browser extension, and applies a jump in time back to it, as
// `@re-runes/react/devtools` does. For development: it does nothing in production, on the server,
// or where the extension is not installed.
import { applyState, connectDevtools, type DevtoolsOptions } from '@re-runes/core/devtools';
import { isReactive, watchEffect } from 'vue';
import { snapshot, untrack } from './internal';

export type { DevtoolsOptions };

// Replaced by the bundler, as in Vue.
declare const process: { env: { NODE_ENV?: string } };

/**
 * Sends the state to Redux DevTools after each change (changes made together are one), and
 * applies a jump in time or a reset from the extension back to it. `state` is an object or an
 * array made by `$state`: `const cart = $state({ items: [] })`. Call it where the state is made,
 * in a `*.rune.ts` file. Returns a function that stops it.
 */
export function devtools(state: object, options: DevtoolsOptions): () => void {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return () => {};
  if (!isReactive(state)) {
    throw new Error(
      're-runes: devtools(state) needs state: an object or array made by $state. ' +
        'A $state number or string is copied when it is passed, and a class instance is not shown.',
    );
  }
  return connectDevtools(options, {
    snapshot: () => snapshot(state),
    watch(listener) {
      let first = true;
      // Reading the whole snapshot follows every change of the state or of anything below it.
      const handle = watchEffect(
        () => {
          snapshot(state);
          if (first) {
            first = false;
            return;
          }
          untrack(listener);
        },
        { flush: 'sync' },
      );
      return () => handle.stop();
    },
    // A copy: the first state is applied again by a reset, and must not be shared with the state.
    apply: (next) => applyState(state, snapshot(next)),
  });
}
