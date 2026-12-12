import { $effect, $state, createContextStore } from '@re-runes/react';

export const log: string[] = [];

export function createBasket(initial: string[]) {
  const items = $state([...initial]);
  $effect(() => {
    log.push(`basket of ${items.length}`);
    return () => log.push('stopped');
  });
  return {
    items,
    get count() {
      return items.length;
    },
    add: (item: string) => void items.push(item),
  };
}

export const [BasketProvider, useBasket] = createContextStore(createBasket);

export class Counter {
  count = $state(0);
  add() {
    this.count++;
  }
}

export const [CounterProvider, useCounter] = createContextStore(() => new Counter());

// A component compiled by React Compiler must not assign to what a hook gave it.
export function toggleTheme(settings: { theme: string }) {
  settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
}

export const [SettingsProvider, useSettings] = createContextStore((theme: string) => {
  const settings = $state({ theme });
  return settings;
});
