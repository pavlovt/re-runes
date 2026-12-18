import { $state } from '@re-runes/react';

// The filter is the customer's choice; the list is a query (see queries.ts).
export class Orders {
  filter = $state<'all' | 'open'>('all');

  show(filter: 'all' | 'open') {
    this.filter = filter;
  }
}
