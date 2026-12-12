// The request guard on the server. Module state is shared by every request, so a write to it
// while a request renders is refused, as in `@re-runes/react`. Add `provideRunesServer()` to the
// server config (`app.config.server.ts`).
import { AsyncLocalStorage } from 'node:async_hooks';
import { provideEnvironmentInitializer, type EnvironmentProviders } from '@angular/core';
import { setServerRenderCheck } from '@re-runes/core';

const request = new AsyncLocalStorage<true>();

/**
 * Each request has its own injector, whose initializer marks the async context of the request,
 * and the core refuses writes to state that was made before it.
 */
export function provideRunesServer(): EnvironmentProviders {
  setServerRenderCheck(() => request.getStore() === true);
  return provideEnvironmentInitializer(() => request.enterWith(true));
}
