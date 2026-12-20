// A lazy route: first loaded while the first request renders.
import { Component, type OnInit } from '@angular/core';
import { $state } from '@re-runes/angular';
import { attempt, log, startup } from './server-state';

export const counter = $state({ n: 0 });
// The body may write to its own state, and to start-up state.
attempt('body: own state', () => counter.n++);
attempt('body: start-up state', () => startup.n++);

export const Lazy = Component({ selector: 'x-lazy', template: 'lazy' })(
  class {
    constructor() {
      attempt('render: module state of the route', () => counter.n++);
      attempt('render: start-up state', () => startup.n++);
    }
  },
);

class Init implements OnInit {
  ngOnInit() {
    // State made during the render belongs to the request.
    const mine = $state({ n: 0 });
    attempt('render: state made in ngOnInit', () => mine.n++);
    log.push('ngOnInit ran');
  }
}
export const WithInit = Component({ selector: 'x-init', template: 'init' })(Init);
