import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useFactory } from '../../../src/index';
import {
  accessors,
  effect,
  state,
  useEffectRune,
  useModuleRune,
  usePreEffectRune,
  useRuneScope,
  useStateRune,
  withRunes,
} from '../../../src/internal';
import { cart } from './store';

type Log = (line: string) => void;

function Effects$({ label, log }: { label: string; log: Log }) {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  const hidden = useStateRune($$scope, 0);
  const enabled = useStateRune($$scope, true);
  useEffectRune(() => {
    const shown = document.getElementById('count')?.textContent;
    log(`run ${label} ${enabled.get() ? count.get() : '-'} dom=${shown}`);
    return () => log('cleanup');
  }, [log, label]);
  useEffectRune(() => {
    log(`hidden ${hidden.get()}`);
  }, [log]);
  return (
    <div>
      <button onClick={() => count.set(count.get() + 1)}>inc</button>
      <button onClick={() => hidden.set(hidden.get() + 1)}>hide</button>
      <button onClick={() => enabled.set(!enabled.get())}>toggle</button>
      <span id="count">{count.get()}</span>
    </div>
  );
}
export const Effects = withRunes(Effects$);

function Clamp$() {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  useEffectRune(() => {
    if (count.get() > 3) count.set(3);
  }, []);
  return <button onClick={() => count.set(count.get() + 5)}>count {count.get()}</button>;
}
export const Clamp = withRunes(Clamp$);

function Order$({ log }: { log: Log }) {
  useRuneScope();
  useEffect(() => log('effect'), [log]);
  usePreEffectRune(() => log('pre'), [log]);
  return null;
}
export const Order = withRunes(Order$);

function Loop$({ log }: { log: Log }) {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  useEffectRune(() => {
    log('run');
    count.set(count.get() + 1);
  }, [log]);
  return <p>{count.get()}</p>;
}
export const Loop = withRunes(Loop$);

function PreLoop$({ log }: { log: Log }) {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  usePreEffectRune(() => {
    log('run');
    count.set(count.get() + 1);
  }, [log]);
  return <p>{count.get()}</p>;
}
export const PreLoop = withRunes(PreLoop$);

export function createTicker(log: Log) {
  const count = state(0);
  effect(() => {
    log(`start ${count.get()}`);
    return () => log('stop');
  });
  return accessors(
    { increment: () => count.set(count.get() + 1) },
    {
      count: {
        get() {
          return count.get();
        },
      },
    },
  ) as { increment(): number; readonly count: number };
}

function Ticker$({ log }: { log: Log }) {
  useRuneScope();
  const ticker = useFactory(() => createTicker(log));
  return <button onClick={() => ticker.increment()}>ticks {ticker.count}</button>;
}
export const Ticker = withRunes(Ticker$);

function PreCleanupChild$({ log }: { log: Log }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  usePreEffectRune(() => {
    void c.get().items.length;
    return () => {
      log(`frozen=${Object.isFrozen(cart.items)}`);
      cart.items.push({ name: 'pre-cleanup' });
    };
  }, [log]);
  return <p>pre-child</p>;
}
const PreCleanupChild = withRunes(PreCleanupChild$);

function PreUnmountParent$({ log }: { log: Log }) {
  const $$scope = useRuneScope();
  const show = useStateRune($$scope, true);
  return (
    <div>
      {show.get() && <PreCleanupChild log={log} />}
      <button onClick={() => flushSync(() => show.set(false))}>unmount-pre</button>
    </div>
  );
}
export const PreUnmountParent = withRunes(PreUnmountParent$);
