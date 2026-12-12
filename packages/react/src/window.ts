// Values of `window` that runes follow, as in `svelte/reactivity/window`. Each
// listens to the browser only while something reads it, and is `undefined` on
// the server and while hydrating.

import type { Cleanup } from './core/graph';
import { ReactiveValue } from './subscriber';
import { serverRenderCheck } from './react/request';

serverRenderCheck();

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

/** Checks on every frame: the browser has no event for these. */
const everyFrame: Start = (update) => {
  let frame = requestAnimationFrame(function check() {
    update();
    frame = requestAnimationFrame(check);
  });
  return () => cancelAnimationFrame(frame);
};

const value = <T>(read: () => T, start: Start) => new ReactiveValue<T | undefined>(read, start, undefined);

export const innerWidth = value(() => window.innerWidth, on('resize'));
export const innerHeight = value(() => window.innerHeight, on('resize'));
export const outerWidth = value(() => window.outerWidth, on('resize'));
export const outerHeight = value(() => window.outerHeight, on('resize'));
export const scrollX = value(() => window.scrollX, on('scroll'));
export const scrollY = value(() => window.scrollY, on('scroll'));
export const screenLeft = value(() => window.screenLeft, everyFrame);
export const screenTop = value(() => window.screenTop, everyFrame);
export const online = value(() => window.navigator.onLine, on('online', 'offline'));

/** Changes when the page is zoomed or moved to a screen with another density. */
export const devicePixelRatio = value(
  () => window.devicePixelRatio,
  (update) => {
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
