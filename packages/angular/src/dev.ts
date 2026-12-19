// Replaced by the bundler, as in Angular. Production is either of two things: Angular's `ngDevMode`
// is false (the Angular CLI defines it), or `process.env.NODE_ENV` is "production" (Vite, webpack).
// Both are asked, as `ngDevMode` alone is no answer when the bundler leaves it out: Angular then
// makes it an object in development mode. `process` itself is missing in the browser, so the read
// is guarded, and stays written as `process.env.NODE_ENV` so that the bundler replaces it.
declare const ngDevMode: unknown;
declare const process: { env: { NODE_ENV?: string } };

const env = (() => {
  try {
    return process.env.NODE_ENV;
  } catch {
    return undefined;
  }
})();

/** True in development: in a production build, `$inspect` and the warnings are off. */
export const DEV: boolean = env !== 'production' && (typeof ngDevMode === 'undefined' || !!ngDevMode);
