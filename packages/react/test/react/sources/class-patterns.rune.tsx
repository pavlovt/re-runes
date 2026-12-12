// Classes and components in one file.
import { $effect, $state, useFactory } from '@re-runes/react';

type Log = (line: string) => void;

class Own {
  n = $state(0);
}

export function CreatesOwnClass() {
  const made = new Own();
  return <p>{made.n}</p>;
}

class Timer {
  ticks = $state(0);

  constructor(log: Log) {
    $effect(() => {
      log(`tick ${this.ticks}`);
      return () => log('stop');
    });
  }

  tick() {
    this.ticks++;
  }
}

export function Clocked({ log }: { log: Log }) {
  const timer = useFactory(() => new Timer(log));
  return <button onClick={() => timer.tick()}>ticks {timer.ticks}</button>;
}

export const createTimer = (log: Log) => new Timer(log);
