import { Component, ChangeDetectionStrategy } from '@angular/core';
import { filter, list } from './posts.rune';

/** `resource`: a fetch that follows shared state, with an answer kept per filter. */
@Component({
  selector: 'app-resource',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="res-filter" (click)="filter.status = filter.status === 'all' ? 'open' : 'all'">showing {{ filter.status }}</button>
    <button id="res-reload" (click)="list.refetch()">reload</button>
    <p id="res-status">{{ list.loading ? 'loading' : list.error ? 'failed' : 'ready' }}</p>
    <ul id="res-list">
      @for (post of list.current; track post.id) {
        <li>{{ post.title }}</li>
      }
    </ul>
  `,
})
export class ResourceDemo {
  filter = filter;
  list = list;
}
