// Whether this is a server, in one place. Not by `window`, which some servers define. Read each time, for tests.

/**
 * Set by `testAsBrowser()` of `@re-runes/core/testing`. On `globalThis`, by a name: a test may load two copies of this
 * package, and a library that is built on it reads the same mark.
 */
export const BROWSER = /* @__PURE__ */ Symbol.for('re-runes.browser');

export const onServer = (): boolean =>
  typeof document === 'undefined' && (globalThis as { [BROWSER]?: boolean })[BROWSER] !== true;
