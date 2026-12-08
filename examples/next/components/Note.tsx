'use client';

import { $state } from '@re-runes/react';
import { entryState } from '@re-runes/react/reactivity';
import Link from 'next/link';

// Kept with the history entry: Back and a reload find it, a new visit starts empty.
export function Note() {
  const note = $state(entryState('note', ''));
  return (
    <section>
      <input aria-label="Note" value={note.current} onChange={(e) => (note.current = e.target.value)} />
      <Link href="/entry?visit=2">Visit again</Link> <Link href="/browser">Leave</Link>
    </section>
  );
}
