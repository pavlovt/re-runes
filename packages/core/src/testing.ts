// For tests alone. It loads nothing of the runtime, so a setup file can call it before the runtime is there.

import { BROWSER } from './server';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };

/**
 * Lets a test in plain Node, with no `document`, run as in a browser: a `resource` shows each answer and write, its
 * readers start it, and `persisted` keeps what is written. Call it in a setup file, before anything imports re-runes.
 * `testAsBrowser(false)` takes it back.
 *
 * It throws in production: on a server, what one visitor loaded would be shown to the next.
 */
export function testAsBrowser(on = true): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      're-runes: testAsBrowser() is for tests, and throws when NODE_ENV is "production". On a server it would show ' +
        'what one visitor loaded to the next.',
    );
  }
  (globalThis as { [BROWSER]?: boolean })[BROWSER] = on;
}
