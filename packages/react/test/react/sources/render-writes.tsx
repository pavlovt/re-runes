import { $state } from '@re-runes/react';
import { setCount } from './store.rune';

export function CallsAWriter() {
  setCount(5);
  return <p>written</p>;
}

export function WritesOwnOnRerender({ reset }: { reset: number }) {
  let count = $state(0);
  if (reset > 0) count = 0;
  return <button onClick={() => count++}>count {count}</button>;
}
