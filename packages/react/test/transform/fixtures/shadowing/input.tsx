import { $state as signal } from '@re-runes/react';

function lookalike($state: (v: number) => number) {
  return $state(1);
}

export function Shadow({ items }: { items: number[] }) {
  let count = signal(0);
  const pair = signal({ a: 1, b: 2 });
  // Destructuring copies the values once; the copies are not reactive.
  const { a, b } = pair;

  return (
    <ul>
      {items.map((count) => (
        <li key={count}>{count}</li>
      ))}
      <li
        onClick={() => {
          const signal = (n: number) => n;
          let count = signal(1);
          count++;
          return count;
        }}
      >
        {count} {a} {b} {lookalike(String.length ? (v) => v : (v) => v)}
      </li>
      <li onClick={() => count++}>next</li>
    </ul>
  );
}
