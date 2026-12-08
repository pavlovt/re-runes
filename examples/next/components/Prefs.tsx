'use client';

import { prefs } from '@/stores/prefs.rune';

// Persisted state: the first paint shows the initial value, then what is stored.
export function Prefs() {
  return (
    <section>
      <p data-testid="theme">theme {prefs.current.theme}</p>
      <p data-testid="visits">visits {prefs.current.visits}</p>
      <button onClick={() => (prefs.current.theme = prefs.current.theme === 'light' ? 'dark' : 'light')}>Toggle theme</button>
      <button onClick={() => prefs.current.visits++}>Visit</button>
    </section>
  );
}
