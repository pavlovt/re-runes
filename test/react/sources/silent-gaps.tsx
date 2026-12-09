import type { ReactNode } from 'react';
import { $state } from '@re-runes/react';
import { box, gaps } from './silent-gaps.rune';

/** Has runes of its own, and renders what it is given. */
export function Parent({ children }: { children?: ReactNode }) {
  let n = $state(0);
  return (
    <section>
      <button onClick={() => n++}>n {n}</button>
      {children}
    </section>
  );
}

/** Follows `owner` of shared state, and nothing else of it. */
export function Owner() {
  return <p data-testid="owner">{gaps.owner}</p>;
}

/** Follows both, as `Parent` renders it. */
export function ParentReadsItems({ children }: { children?: ReactNode }) {
  let n = $state(0);
  return (
    <section>
      <button onClick={() => n++}>n {n}</button>
      <i data-testid="parent-items">{gaps.items.length}</i>
      {children}
    </section>
  );
}

function useCount() {
  let count = $state(0);
  return { count, bump: () => count++ };
}

/** A custom hook with runes of its own, then a read of shared state after it. */
export function AfterHook() {
  const { count } = useCount();
  return (
    <p data-testid="after-hook">
      {count} {gaps.owner} {box.label}
    </p>
  );
}

import type { Box } from './silent-gaps.rune';

/** Has runes, but gets the instance from a parent that has none. */
export function ShowOther({ held }: { held: Box }) {
  let n = $state(0);
  return (
    <p data-testid="other" onClick={() => n++}>
      {held.other} {n}
    </p>
  );
}
