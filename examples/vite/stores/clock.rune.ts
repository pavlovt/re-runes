// A factory with an effect: `useFactory` starts it after mount and stops it on unmount.
import { $effect, $state } from '@re-runes/react';

export function createClock(ms: number, onTick: () => void) {
  let ticks = $state(0);
  $effect(() => {
    const id = setInterval(() => {
      ticks++;
      onTick();
    }, ms);
    return () => clearInterval(id);
  });
  return {
    get ticks() {
      return ticks;
    },
  };
}
