import { $state } from '@re-runes/react';
import { entryState } from '@re-runes/react/reactivity';

// Kept with the history entry: Back and a reload find it, a new visit starts empty.
export function Note() {
  const note = $state(entryState('note', ''));
  return (
    <section>
      <input aria-label="Note" value={note.current} onChange={(e) => (note.current = e.target.value)} />
      <a href="/entry?visit=2">Visit again</a> <a href="/browser">Leave</a>
    </section>
  );
}
