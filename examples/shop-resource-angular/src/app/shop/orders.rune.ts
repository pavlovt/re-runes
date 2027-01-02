import { $state } from '@re-runes/angular';
// `resource` from re-runes, not the `resource` of @angular/core, which means something else.
import { resource, type Resource } from '@re-runes/angular/reactivity';
import { api, type Order } from './api';
import { requests } from './failures.rune';
import type { Session } from './session.rune';

export class Orders {
  session: Session;
  filter = $state<'all' | 'open'>('all');
  history: Resource<Order[]>;

  constructor(session: Session) {
    this.session = $state.raw(session);
    this.history = $state.raw(
      resource(
        // The user's id is in the source: another user is another key, never the first one's list.
        () => (this.session.user ? { user: this.session.user.id, filter: this.filter } : undefined),
        ({ filter }, { signal }) => api.orders(filter, signal),
        // The list of the filter before stays while the next one loads. `clear()` at the sign-out drops it.
        { staleTime: 30_000, keepPrevious: true, name: 'orders', groups: [requests] },
      ),
    );
  }

  show(filter: 'all' | 'open') {
    this.filter = filter;
  }
}
