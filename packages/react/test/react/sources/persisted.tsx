import { $state } from '@re-runes/react';
import { persisted } from '@re-runes/react/reactivity';
import { memo } from 'react';
import { prefs } from './persisted-store.rune';

export function Theme() {
  return (
    <button data-testid="theme" onClick={() => (prefs.current.theme = prefs.current.theme === 'light' ? 'dark' : 'light')}>
      {prefs.current.theme}
    </button>
  );
}

export const Size = memo(function Size({ size }: { size: number }) {
  return <p data-testid="size">size {size}</p>;
});

export function Sized() {
  return <Size size={prefs.current.size} />;
}

export function Draft() {
  const draft = $state(persisted('draft', '', { storage: 'session' }));
  return <input data-testid="draft" value={draft.current} onChange={(e) => (draft.current = e.target.value)} onBlur={() => draft.flush()} />;
}
