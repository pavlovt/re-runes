'use client';

import { useState } from 'react';
import { $effect, $state, useFactory } from '@re-runes/react';
import { createClock } from '@/stores/clock.rune';
import '@/stores/mirror.rune';
import { Catch } from './Catch';

// What the tests read: how often effects have run.
declare global {
  interface Window {
    titleRuns?: number;
    beats?: number;
  }
}

export function Title() {
  let count = $state(0);
  let other = $state(0);
  $effect(() => {
    document.title = `count ${count}`;
    window.titleRuns = (window.titleRuns ?? 0) + 1;
  });
  return (
    <p>
      <button onClick={() => count++}>count {count}</button>
      <button onClick={() => other++}>other {other}</button>
    </p>
  );
}

function Clock() {
  const clock = useFactory(() =>
    createClock(50, () => {
      window.beats = (window.beats ?? 0) + 1;
    }),
  );
  return <p data-testid="ticks">{clock.ticks}</p>;
}

function Loop() {
  let count = $state(0);
  $effect(() => {
    count++;
  });
  return <p>{count}</p>;
}

export function Effects() {
  const [clock, setClock] = useState(true);
  const [loop, setLoop] = useState(false);
  return (
    <>
      <Title />
      <button onClick={() => setClock(false)}>Stop the clock</button>
      {clock && <Clock />}
      <button onClick={() => setLoop(true)}>Start a loop</button>
      <Catch>{loop && <Loop />}</Catch>
    </>
  );
}
