import { $state, createContextStore } from '@re-runes/react';

/** What the effects of effect-instances.tsx did, in order. */
export const log: string[] = [];

export class Search {
  text = $state('');
  hits = $state(0);

  /** Reads no state. */
  open() {
    log.push('open');
    // As a subscription does whose first event comes at once.
    this.hits = log.length;
    return () => void log.push('close');
  }

  label() {
    return `text ${this.text}`;
  }
}

export class Shop {
  search = $state.raw(new Search());
  get current() {
    return this.search;
  }
}

export const shop = new Shop();
export const [ShopProvider, useShop] = createContextStore(() => shop);

export function createCounter() {
  let count = $state(0);
  let other = $state(0);
  return {
    get count() {
      return count;
    },
    get other() {
      return other;
    },
    read: () => `count ${count}`,
    add: () => void count++,
    addOther: () => void other++,
    start: () => void log.push('start'),
  };
}

export function createList() {
  const list = $state({ items: ['a'], filter: '' });
  return list;
}

type Listed = ReturnType<typeof createList>;
export const addItem = (list: Listed) => void list.items.push('b');
export const addFilter = (list: Listed) => void (list.filter += 'x');
