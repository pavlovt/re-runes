'use client';

import { $state } from '@re-runes/react';

export function Counter() {
  let count = $state(0);
  return <button onClick={() => count++}>Clicked {count} times</button>;
}
