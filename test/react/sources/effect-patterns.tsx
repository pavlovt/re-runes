import { $derived, $effect, $state, getAbortSignal, untrack } from '@re-runes/react';
import { settings } from './effect-patterns-store.rune';

type Log = (line: string) => void;

export function Greeting({ name, log }: { name: string; log: Log }) {
  const greeting = $derived(`hello ${name}`);
  function say() {
    log(greeting);
  }
  $effect(() => say());
  return <p>{greeting}</p>;
}

export function Theme({ log }: { log: Log }) {
  $effect(() => {
    log(`theme ${settings.theme}`);
  });
  return null;
}

export function Nested({ log }: { log: Log }) {
  let outer = $state(0);
  let inner = $state(0);
  $effect(() => {
    log(`outer ${outer} ${untrack(() => inner)}`);
    $effect(() => {
      log(`inner ${inner}`);
      return () => log('inner stopped');
    });
  });
  return (
    <>
      <button onClick={() => outer++}>outer</button>
      <button onClick={() => inner++}>inner</button>
    </>
  );
}

export function Search({ log }: { log: (line: string) => void }) {
  let query = $state('a');
  $effect(() => {
    const abort = getAbortSignal();
    const value = query;
    log(`start ${value}`);
    abort.addEventListener('abort', () => log(`abort ${value}`));
  });
  return <input aria-label="query" value={query} onChange={(e) => (query = e.target.value)} />;
}

export function Doubled({ n, log }: { n: number; log: (line: string) => void }) {
  const doubled = $derived.by(() => {
    getAbortSignal().addEventListener('abort', () => log(`abort ${n}`));
    return n * 2;
  });
  return <p>{doubled}</p>;
}
