// The request guard on the server. Module state is shared by every request, so a write to it while
// a request renders is refused, as in `@re-runes/react` and `@re-runes/angular`. Make the app of
// each request with `createSSRApp(App).use(runesServer)`, in a build for the server.
import { AsyncLocalStorage } from 'node:async_hooks';
import { setServerRenderCheck } from '@re-runes/core';

const request = new AsyncLocalStorage<true>();

/**
 * A Vue plugin. It marks the async context of the request that makes the app, and core refuses
 * writes to state that was made before it. Needs the Vite plugin of this package, which compiles
 * state with a check when it builds for the server.
 */
export const runesServer = {
  install(): void {
    setServerRenderCheck(() => request.getStore() === true);
    request.enterWith(true);
  },
};
