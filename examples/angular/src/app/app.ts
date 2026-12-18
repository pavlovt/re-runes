import { Component, ChangeDetectionStrategy, Injectable, inject, input } from '@angular/core';
import { $state, $derived, $effect, untrack } from '@re-runes/angular';
import { RouterOutlet } from '@angular/router';
import { Browser } from './browser';
import { ResourceDemo } from './resource-demo';
import { Todo, todos, cart, add, stats } from './todos.rune';

class Counter {
  n: number;
  constructor(n: number) {
    this.n = $state(n);
  }
  inc() {
    this.n++;
  }
}

@Injectable({ providedIn: 'root' })
export class Session {
  user = $state('anon');
  upper = $derived(this.user.toUpperCase());
}

@Component({
  selector: 'app-child',
  template: `<b id="child">{{ shout }}</b>`,
})
export class Child {
  name = input.required<string>();
  extra = $state('!');
  shout = $derived(this.name().toUpperCase() + this.extra);
}

@Component({
  selector: 'app-root',
  imports: [Child, Browser, ResourceDemo, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-child name="abc" />
    <app-browser />
    <app-resource />
    <router-outlet />
    <button id="login" (click)="session.user = 'bob'">{{ session.upper }}</button>
    <button id="counter" (click)="count = count + 1">{{ count }} / {{ double }} {{ label }}</button>
    <button id="reset" (click)="count = 0">reset</button>
    <span id="log">{{ log.length }}</span>
    <button id="class" (click)="c.inc()">{{ c.n }}</button>
    <ul id="todos">
      @for (t of todos; track t.text) {
        <li (click)="t.done = !t.done">{{ t.label }}</li>
      }
    </ul>
    <span id="left">{{ left }} left</span>
    <input id="draft" [value]="draft" (input)="draft = $any($event.target).value" />
    <button id="addtodo" (click)="addTodo()">add</button>
    <button id="add" (click)="add({ name: 'x', price: 3 })">Add {{ cart.total }} ({{ cart.items.length }}) added={{ stats.added }}</button>
    <button id="pushdirect" (click)="cart.items.push({ name: 'y', price: 1 })">push</button>
  `,
})
export class App {
  session = inject(Session);
  count = $state(0);
  double = $derived(this.count * 2);
  label = $derived.by(() => (this.count % 2 ? 'odd' : 'even'));
  log: string[] = $state([]);
  draft = $state('');
  c = new Counter(5);
  todos = todos;
  cart = cart;
  stats = stats;
  add = add;
  left = $derived(todos.filter((t) => !t.done).length);

  constructor() {
    $effect(() => {
      document.title = `Count: ${this.count}`;
      untrack(() => this.log.push(`seen ${this.count}`));
    });
  }

  addTodo() {
    todos.push(new Todo(this.draft));
    this.draft = '';
  }
}
