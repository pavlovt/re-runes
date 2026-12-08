import { createSubscriber, MediaQuery } from '@re-runes/react/reactivity';

export const wide = new MediaQuery('(min-width: 600px)');

// An outside source that the tests change, followed through a getter.
let clicks = 0;
const listeners = new Set<() => void>();

export function click() {
  clicks++;
  for (const listener of listeners) listener();
}

export const listening = () => listeners.size;

const subscribe = createSubscriber((update) => {
  listeners.add(update);
  return () => listeners.delete(update);
});

export const counter = {
  get clicks() {
    subscribe();
    return clicks;
  },
};

export function clickCount() {
  subscribe();
  return clicks;
}
