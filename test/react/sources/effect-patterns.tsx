import { $derived, $effect, $state, untrack } from '@re-runes/react';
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
