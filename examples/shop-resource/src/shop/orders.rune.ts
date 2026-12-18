import { $state } from '@re-runes/react';
import { resource, type Resource } from '@re-runes/react/reactivity';
import { api, type Order } from './api';
import type { Session } from './session.rune';

export class Orders {
  session: Session;
  filter = $state<'all' | 'open'>('all');
  history: Resource<Order[]>;

  constructor(session: Session) {
    this.session = $state.raw(session);
    this.history = $state.raw(
      resource(
        () => (this.session.signedIn ? this.filter : undefined),
        (filter, { signal }) => api.orders(filter, signal),
        { staleTime: 30_000, name: 'orders' },
      ),
    );
  }

  show(filter: 'all' | 'open') {
    this.filter = filter;
  }
}
