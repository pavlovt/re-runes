import { $state } from '@re-runes/react';
import { entryState } from '@re-runes/react/reactivity';

export function Note() {
  const note = $state(entryState('note', ''));
  return <input data-testid="note" value={note.current} onChange={(e) => (note.current = e.target.value)} />;
}
