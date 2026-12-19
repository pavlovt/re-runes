// `@re-runes/angular/devtools`: shows state in the Redux DevTools browser extension, and applies a
// jump in time back to it, as `@re-runes/react/devtools` does. State that is an object or an array
// made by `$state` is core's own, so core's version does it. For development: it does nothing in
// production, on the server, or where the extension is not installed.
import { devtools as show, type DevtoolsOptions } from '@re-runes/core/devtools';

export type { DevtoolsOptions };

/**
 * Sends the state to Redux DevTools after each change (changes made together are one), and
 * applies a jump in time or a reset from the extension back to it. `state` is an object or an
 * array made by `$state`: `export const cart = $state({ items: [] })`. Call it where the state is
 * made, in a `*.rune.ts` file. Returns a function that stops it.
 */
export function devtools(state: object, options: DevtoolsOptions): () => void {
  try {
    return show(state, options);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('needs state')) throw error;
    throw new Error(
      're-runes: devtools(state) needs state: an object or array made by $state. ' +
        'A class instance is not shown (its fields are signals), and a $state number or string is copied when it is passed.',
      { cause: error },
    );
  }
}
