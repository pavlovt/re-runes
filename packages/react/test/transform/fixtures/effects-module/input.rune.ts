import { $effect, $state } from '@re-runes/react';

let count = $state(0);

export const stop = $effect.root(() => {
  $effect(() => {
    console.log(count);
  });
  $effect.pre(() => console.log('before', count));
  return () => console.log('stopped');
});

export function createTimer(ms: number) {
  let ticks = $state(0);
  $effect(() => {
    const id = setInterval(() => ticks++, ms);
    return () => clearInterval(id);
  });
  return {
    get ticks() {
      return ticks;
    },
  };
}

export function add() {
  count++;
}
