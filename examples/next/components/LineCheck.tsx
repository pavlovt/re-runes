'use client';

// tests/build.spec.ts checks that this error points to the line that throws it.
import { totals } from '@/stores';

export function LineCheck() {
  const fail = () => {
    throw new Error(`RR_LINE_CHECK with ${totals.count} items`);
  };
  return <button onClick={fail}>Throw</button>;
}
