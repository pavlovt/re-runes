// The components of fixtures/inputs.tsx, written with runes.
import { $state } from '@re-runes/react';
import { profile } from './store.rune';

export function Inputs() {
  let text = $state('abc');
  const form = $state({ name: 'abc' });
  return (
    <div>
      <input aria-label="primitive" value={text} onChange={(e) => (text = e.target.value)} />
      <input aria-label="object" value={form.name} onChange={(e) => (form.name = e.target.value)} />
      <input
        aria-label="module"
        value={profile.name}
        onChange={(e) => (profile.name = e.target.value)}
      />
    </div>
  );
}
