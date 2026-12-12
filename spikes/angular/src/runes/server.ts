// Server side of the request guard: says to the core that a request is being rendered.
import { AsyncLocalStorage } from 'node:async_hooks';
import { provideEnvironmentInitializer } from '@angular/core';
import { setServerRenderCheck } from '@re-runes/core';

const request = new AsyncLocalStorage<true>();
setServerRenderCheck(() => request.getStore() === true);

/** In the server config: each request has an environment injector, which marks its async context. */
export const provideRunesServer = () => provideEnvironmentInitializer(() => request.enterWith(true));
