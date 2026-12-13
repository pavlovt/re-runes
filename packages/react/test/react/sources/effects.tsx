// The components of fixtures/effects.tsx, written with runes.
import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { $effect, $state, useFactory } from '@re-runes/react';
import { createTicker as ticker } from './effects-ticker.rune';
import { cart } from './store.rune';

type Log = (line: string) => void;

export function Effects({ label, log }: { label: string; log: Log }) {
  let count = $state(0);
  let hidden = $state(0);
  let enabled = $state(true);
  $effect(() => {
    const shown = document.getElementById('count')?.textContent;
    log(`run ${label} ${enabled ? count : '-'} dom=${shown}`);
    return () => log('cleanup');
  });
  $effect(() => {
    log(`hidden ${hidden}`);
  });
  return (
    <div>
      <button onClick={() => count++}>inc</button>
      <button onClick={() => hidden++}>hide</button>
      <button onClick={() => (enabled = !enabled)}>toggle</button>
      <span id="count">{count}</span>
    </div>
  );
}

export function Clamp() {
  let count = $state(0);
  $effect(() => {
    if (count > 3) count = 3;
  });
  return <button onClick={() => (count += 5)}>count {count}</button>;
}

export function Order({ log }: { log: Log }) {
  useEffect(() => log('effect'), [log]);
  $effect.pre(() => log('pre'));
  return null;
}

export function Loop({ log }: { log: Log }) {
  let count = $state(0);
  $effect(() => {
    log('run');
    count++;
  });
  return <p>{count}</p>;
}

export function PreLoop({ log }: { log: Log }) {
  let count = $state(0);
  $effect.pre(() => {
    log('run');
    count++;
  });
  return <p>{count}</p>;
}

// The factory itself is in a *.rune file, which only such a file may re-export.
export const createTicker = (log: Log) => ticker(log);

export function Ticker({ log }: { log: Log }) {
  const made = useFactory(() => createTicker(log));
  return <button onClick={() => made.increment()}>ticks {made.count}</button>;
}

function PreCleanupChild({ log }: { log: Log }) {
  $effect.pre(() => {
    void cart.items.length;
    return () => {
      log(`frozen=${Object.isFrozen(cart.items)}`);
      cart.items.push({ name: 'pre-cleanup' });
    };
  });
  return <p>pre-child</p>;
}

export function PreUnmountParent({ log }: { log: Log }) {
  let show = $state(true);
  return (
    <div>
      {show && <PreCleanupChild log={log} />}
      <button onClick={() => flushSync(() => (show = false))}>unmount-pre</button>
    </div>
  );
}
