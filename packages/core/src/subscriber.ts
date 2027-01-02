// `createSubscriber` and `MediaQuery`, as in `svelte/reactivity`: values from
// outside the state graph, such as the browser's, that runes follow while
// something listens to them.

import { type Cleanup, WatchedSignal, batch } from './graph';
import { isHydrating } from './hydration';
import { reactiveInstance } from './proxy';

/**
 * Lets runes follow a value from outside. Call the returned function where the
 * value is read: in a `$derived`, an `$effect` or a getter that one of them
 * reads. `start` runs when the first of them listens, and gets a function to
 * call when the value changes; what it returns runs after the last one stops.
 */
export function createSubscriber(start: (update: () => void) => Cleanup | void): () => void {
  const version: WatchedSignal = new WatchedSignal(() => start(() => batch(() => version.bump())));
  return () => void version.get();
}

// `testAsBrowser()` does not change it: there is no browser to read the value from.
const onServer = () => typeof document === 'undefined';

/**
 * A value read from the browser. It is state, like a reactive built-in: render
 * gets a new view of it after a change. On the server and while hydrating it is
 * `fallback`, so that the HTML matches; the real value follows once listened to.
 */
export class ReactiveValue<T> {
  readonly #read: () => T;
  readonly #fallback: T;
  readonly #state;
  /** The fallback was shown in place of the real value. */
  #stood = false;

  constructor(read: () => T, start: (update: () => void) => Cleanup | void, fallback: T) {
    this.#read = read;
    this.#fallback = fallback;
    this.#state = reactiveInstance(
      this,
      (update) => {
        if (onServer()) return;
        return start(update);
      },
      undefined,
      (update) => {
        if (onServer() || isHydrating() || !this.#stood) return;
        this.#stood = false;
        update();
      },
    );
  }

  get current(): T {
    this.#state.watch();
    if (onServer() || isHydrating()) {
      this.#stood = true;
      return this.#fallback;
    }
    return this.#read();
  }
}

/**
 * Whether a media query matches, as `window.matchMedia(query).matches`, followed
 * while something listens. `fallback` is what the server and hydration give.
 */
export class MediaQuery extends ReactiveValue<boolean> {
  constructor(query: string, fallback = false) {
    let list: MediaQueryList | undefined;
    const media = () => (list ??= window.matchMedia(query));
    super(
      () => media().matches,
      (update) => {
        const watched = media();
        watched.addEventListener('change', update);
        return () => watched.removeEventListener('change', update);
      },
      fallback,
    );
  }
}
