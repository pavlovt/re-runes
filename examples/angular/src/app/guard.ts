import { Component } from '@angular/core';
import { Todo, todos } from './todos.rune';

/** Changes module state while it renders: refused on the server, where the state is shared by every request. */
@Component({ selector: 'app-guard', template: `<p id="guard">{{ todos.length }} todos</p>` })
export class Guard {
  todos = todos;
  constructor() {
    if (typeof document === 'undefined') todos.push(new Todo('leak'));
  }
}
