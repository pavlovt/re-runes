// Values of `window` that runes follow, as in `svelte/reactivity/window`. Each
// listens to the browser only while something reads it, and is `undefined` on
// the server and while hydrating.

import type { Cleanup } from './graph';
import { moduleEnd, moduleStart } from './guard';
import { ReactiveValue } from './subscriber';
type Start = (update: () => void) => Cleanup;

/** Listens to events of `window`. */
const on =
  (...events: string[]): Start =>
  (update) => {
    for (const event of events) window.addEventListener(event, update, { passive: true });
    return () => {
      for (const event of events) window.removeEventListener(event, update);
    };
  };

/** Checks `read` on every frame, as the browser has no event for it; updates only on a change. */
const everyFrame =
  (read: () => unknown): Start =>
  (update) => {
    let last = read();
    let stopped = false;
    let frame: number | undefined;
    const check = () => {
      if (stopped) return;
      const next = read();
      if (!Object.is(next, last)) {
        last = next;
        update();
      }
      if (!stopped) frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => {
      stopped = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  };

const value = <T>(read: () => T, start: Start) => new ReactiveValue<T | undefined>(read, start, undefined);

// These are made when the module is evaluated, which may be while a component renders.
moduleStart();

export const innerWidth = value(() => window.innerWidth, on('resize'));
export const innerHeight = value(() => window.innerHeight, on('resize'));
export const outerWidth = value(() => window.outerWidth, on('resize'));
export const outerHeight = value(() => window.outerHeight, on('resize'));
export const scrollX = value(() => window.scrollX, on('scroll'));
export const scrollY = value(() => window.scrollY, on('scroll'));
export const screenLeft = value(() => window.screenLeft, everyFrame(() => window.screenLeft));
export const screenTop = value(() => window.screenTop, everyFrame(() => window.screenTop));
export const online = value(() => window.navigator.onLine, on('online', 'offline'));

/** Changes when the page is zoomed or moved to a screen with another density. */
export const devicePixelRatio = value(
  () => window.devicePixelRatio,
  (update) => {
    // Not every environment has it, e.g. jsdom: the value is then read, but not followed.
    if (typeof window.matchMedia !== 'function') return () => {};
    let list: MediaQueryList | null = null;
    const watch = () => {
      list?.removeEventListener('change', changed);
      list = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      list.addEventListener('change', changed);
    };
    const changed = () => {
      watch();
      update();
    };
    watch();
    return () => list?.removeEventListener('change', changed);
  },
);

moduleEnd();
