// Shows state in the Redux DevTools browser extension, and applies a jump in
// time back to it. For development: it does nothing in production, on the
// server, or where the extension is not installed.

import { batch, effect, untrack } from './graph';
import { proxyVersion, snapshot } from './proxy';
// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };

/** The part of the extension's API that is used. */
interface Connection {
  init(state: unknown): void;
  send(action: { type: string }, state: unknown): void;
  subscribe(listener: (message: Message) => void): (() => void) | void;
  unsubscribe?(): void;
}

interface Message {
  type: string;
  payload?: { type?: string };
  /** The state to show, as JSON text. */
  state?: string;
}

interface Extension {
  connect(options: { name: string }): Connection;
}

export interface DevtoolsOptions {
  /** The name of the instance in the extension. */
  name: string;
}

function descriptorOf(target: object, key: PropertyKey): PropertyDescriptor | undefined {
  for (let current: object | null = target; current; current = Object.getPrototypeOf(current) as object | null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor) return descriptor;
  }
  return undefined;
}

/** Replaces what `target` holds by `next`, in place, so that everything reading it hears. */
export function applyState(target: object, next: unknown): void {
  if (typeof next !== 'object' || next === null) return;
  untrack(() =>
    batch(() => {
      if (Array.isArray(target)) {
        if (Array.isArray(next)) {
          // Not `splice(0, n, ...next)`: a long array is more arguments than a call can take.
          target.length = next.length;
          for (let index = 0; index < next.length; index++) target[index] = next[index];
        }
        return;
      }
      const record = target as Record<string, unknown>;
      for (const key of Object.keys(record)) if (!Object.hasOwn(next, key)) delete record[key];
      for (const [key, value] of Object.entries(next)) {
        if (key === '__proto__') continue;
        const descriptor = descriptorOf(target, key);
        if (descriptor && ('value' in descriptor ? !descriptor.writable : !descriptor.set)) continue;
        record[key] = value;
      }
    }),
  );
}

function equal(a: unknown, b: unknown, seen: WeakMap<object, WeakSet<object>>): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  let paired = seen.get(a);
  if (paired?.has(b)) return true;
  if (!paired) seen.set(a, (paired = new WeakSet()));
  paired.add(b);

  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime());
  }
  if (a instanceof RegExp || b instanceof RegExp) {
    return a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i], seen)) return false;
    return true;
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false;
    for (const [key, value] of a) {
      if (!b.has(key) || !equal(value, b.get(key), seen)) return false;
    }
    return true;
  }
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set) || !(b instanceof Set) || a.size !== b.size) return false;
    for (const value of a) if (!b.has(value)) return false;
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !equal(recA[key], recB[key], seen)) return false;
  }
  return true;
}

/** The keys of an object whose contents differ, to name the change. */
function changed(before: unknown, after: unknown): string[] {
  // Indexes of an array say little: those changes are just `update`.
  if (typeof before !== 'object' || typeof after !== 'object' || !before || !after) return [];
  if (Array.isArray(before) || Array.isArray(after)) return [];
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (key) => !equal(a[key], b[key], new WeakMap([[before, new WeakSet([after])]])),
  );
}

/** What `connectDevtools` needs to know of a state: how to read it, hear it and set it. */
export interface DevtoolsState {
  /** A plain copy of the state as it is. */
  snapshot(): unknown;
  /** Calls `listener` after a change of the state or of anything below it. Returns what stops listening. */
  watch(listener: () => void): () => void;
  /** Sets the state to `next`, in place, so that everything reading it hears. */
  apply(next: unknown): void;
}

/**
 * Sends the state to Redux DevTools after each change (changes made together
 * are one), and applies a jump in time or a reset from the extension back to it.
 * For a framework that has its own reactivity: `devtools` below is for core's.
 * Returns a function that stops it.
 */
export function connectDevtools(options: DevtoolsOptions, state: DevtoolsState): () => void {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return () => {};
  const extension = (window as { __REDUX_DEVTOOLS_EXTENSION__?: Extension }).__REDUX_DEVTOOLS_EXTENSION__;
  if (!extension) return () => {};
  const connection = extension.connect({ name: options.name });
  const initial = state.snapshot();
  let last: unknown = initial;
  connection.init(initial);

  // What the extension set the state to must not be sent back as a change.
  let applying = false;
  let queued = false;
  let stopped = false;

  const send = () => {
    queued = false;
    if (stopped) return;
    const next = state.snapshot();
    const keys = changed(last, next);
    last = next;
    connection.send({ type: keys.length > 0 ? `update ${keys.join(', ')}` : 'update' }, next);
  };

  const stop = state.watch(() => {
    if (applying || queued) return;
    queued = true;
    queueMicrotask(send);
  });

  const apply = (next: unknown) => {
    applying = true;
    try {
      state.apply(next);
    } finally {
      applying = false;
    }
    last = state.snapshot();
  };

  const go = (text: string | undefined) => {
    if (text === undefined) return;
    let next: unknown;
    try {
      next = JSON.parse(text);
    } catch {
      return;
    }
    apply(next);
  };

  const unsubscribe = connection.subscribe((message) => {
    if (stopped || message.type !== 'DISPATCH') return;
    switch (message.payload?.type) {
      case 'JUMP_TO_STATE':
      case 'JUMP_TO_ACTION':
        go(message.state);
        break;
      case 'ROLLBACK':
        go(message.state);
        connection.init(state.snapshot());
        break;
      case 'RESET':
        apply(initial);
        connection.init(last);
        break;
      case 'COMMIT':
        connection.init(state.snapshot());
        break;
    }
  });

  return () => {
    stopped = true;
    stop();
    if (typeof unsubscribe === 'function') unsubscribe();
    else connection.unsubscribe?.();
  };
}

/**
 * Sends the state to Redux DevTools after each change (changes made together
 * are one), and applies a jump in time or a reset from the extension back to it.
 * `state` is an object, array or class instance made by `$state`. Call it
 * where the state is made, in a `*.rune` file. Returns a function that stops it.
 */
export function devtools(state: object, options: DevtoolsOptions): () => void {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return () => {};
  const version = proxyVersion(state);
  if (!version) {
    throw new Error(
      're-runes: devtools(state) needs state: an object or array made by $state, or an instance of a class ' +
        'with rune fields. It got a value that is not reactive, perhaps one that was copied when it was passed.',
    );
  }
  return connectDevtools(options, {
    snapshot: () => snapshot(state),
    watch(listener) {
      let first = true;
      return effect(() => {
        // Every change of the state or of anything below it.
        version.get();
        if (first) {
          first = false;
          return;
        }
        listener();
      });
    },
    // A copy: the first state is applied again by a reset, and must not be shared with the state.
    apply: (next) => applyState(state, snapshot(next)),
  });
}
