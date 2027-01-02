import { useState } from 'react';
import { feed, orders } from './previous.rune';

/** Reads nothing but whose data it is. */
export function Dimmed() {
  return <p>{orders.previous ? 'dimmed' : 'clear'}</p>;
}

export function Orders() {
  return <ul aria-busy={orders.previous}>{orders.current ?? 'loading'}</ul>;
}

export function More() {
  const [n, set] = useState(0);
  return <button onClick={() => set(n + 1)}>{feed.moreError ? 'try again' : `pages ${feed.current?.length ?? 0}`}</button>;
}
