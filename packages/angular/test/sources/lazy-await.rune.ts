// A lazy route with a top-level await.
import { Component } from '@angular/core';
import { $state } from '@re-runes/angular';
import { attempt, log, startup } from './server-state';

// A wait that fails and is caught: what the body makes after it is module state all the same.
let seed = 0;
try {
  seed = await new Promise<number>((_, reject) => setTimeout(() => reject(new Error('offline')), 1));
} catch {
  seed = 5;
}
export const config = $state({ ready: false, data: seed });
attempt('body: before the await', () => config.data++);
config.data = await new Promise<number>((resolve) => setTimeout(() => resolve(1), 1));
attempt('body: after the await', () => (config.ready = true));
attempt('body: start-up state after the await', () => startup.n++);
log.push('body ran to its end');

export const Lazy = Component({ selector: 'x-lazy', template: 'lazy' })(
  class {
    constructor() {
      attempt('render: module state of the route', () => config.data++);
      attempt('render: start-up state', () => startup.n++);
    }
  },
);
