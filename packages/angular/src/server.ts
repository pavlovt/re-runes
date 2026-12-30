// The request guard on the server. Module state is shared by every request, so a write to it
// while a request renders is refused, as in `@re-runes/react`. Add `provideRunesServer()` to the
// server config (`app.config.server.ts`).
import { AsyncLocalStorage } from 'node:async_hooks';
import { DestroyRef, inject, provideEnvironmentInitializer, type EnvironmentProviders } from '@angular/core';
import { setServerRenderCheck } from '@re-runes/core';

// What the async context holds is a mark that the injector of the request puts down when it is
// destroyed. `enterWith` has no end of its own: the code that awaited the render (a handler of the
// server, a later task) runs in the same context, and must not be taken for the request.
const request = new AsyncLocalStorage<{ active: boolean }>();

/**
 * Each request has its own injector, whose initializer marks the async context of the request,
 * and the core refuses writes to state that was made before it. A module that is first loaded
 * while the request renders (a lazy route) counts as start-up: Angular marks its body as module
 * code, and what it makes is shared (the markers are in the compiled output of `@re-runes/angular`).
 */
export function provideRunesServer(): EnvironmentProviders {
  // For the warning of a server with no guard (`moduleStart` in internal.ts), read by either copy of the package.
  (globalThis as Record<symbol, unknown>)[Symbol.for('re-runes.angular.server')] = true;
  setServerRenderCheck(() => request.getStore()?.active === true);
  return provideEnvironmentInitializer(() => {
    const mark = { active: true };
    request.enterWith(mark);
    inject(DestroyRef).onDestroy(() => (mark.active = false));
  });
}
