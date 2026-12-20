// A lazy route that makes module state in each way: a handle, an instance with rune fields, a ReactiveMap.
import { Component } from '@angular/core';
import { $state } from '@re-runes/angular';
import { ReactiveMap } from '@re-runes/angular/reactivity';
import { attempt } from './server-state';

let n = $state(0);
export const bump = () => {
  n++;
};

class Cart {
  items = $state(0);
}
export const cart = new Cart();
export const map = new ReactiveMap<string, number>();

// The body may write them.
attempt('body: handle', bump);
attempt('body: instance', () => cart.items++);
attempt('body: ReactiveMap', () => map.set('a', 1));

export const Lazy = Component({ selector: 'x-matrix', template: 'matrix' })(
  class {
    constructor() {
      attempt('render: handle', bump);
      attempt('render: instance', () => cart.items++);
      attempt('render: ReactiveMap', () => map.set('b', 2));
    }
  },
);
