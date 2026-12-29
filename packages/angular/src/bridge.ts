// Lets Angular follow what `@re-runes/core` builds on its own signal graph: `ReactiveDate`,
// `persisted`, `MediaQuery` and the like. A read that Angular makes (in a template, a `computed`)
// also reads a signal that a core effect bumps when the value changes.
//
// Core's effect lives as long as the injection context that made the object (a component, a
// service), and for ever for an object made at module level.

import { signal, untracked, type WritableSignal } from '@angular/core';
import { graphEffect, isHydrating, SERVER, untrack } from '@re-runes/core';
import { followWhole } from './exact';
import { lifetime } from './internal';

interface Bridge {
  version: WritableSignal<number>;
  read: () => unknown;
  stop: (() => void) | undefined;
  dead: boolean;
}

// Read while hydrating, so that they gave what the server gave.
const stood = new Set<Bridge>();

const bridges = new WeakMap<object, Map<PropertyKey, Bridge>>();
/** An owner's own objects, such as the `searchParams` of a URL: they stop with it. */
const parts = new WeakMap<object, Set<object>>();
/** Owners that have been destroyed: a bridge made for one afterwards does not start. */
const gone = new WeakSet<object>();

function release(owner: object): void {
  gone.add(owner);
  for (const bridge of bridges.get(owner)?.values() ?? []) {
    bridge.stop?.();
    bridge.stop = undefined;
    bridge.dead = true;
    stood.delete(bridge);
  }
  for (const part of parts.get(owner) ?? []) release(part);
}

/** Call where the owner is made. Its bridges stop with what made it. */
export function bridgeOwner<T extends object>(owner: T): T {
  lifetime()?.onDestroy(() => release(owner));
  return owner;
}

/**
 * Makes the Angular context that runs this follow what `read` reads from core state. `read` runs
 * in the core effect, once at the start and once for each change, not for each read here: a read
 * of a large value would otherwise copy it every time.
 */
export function bridgeRead(owner: object, key: PropertyKey, read: () => unknown): void {
  // Nothing follows a value on the server, and starting to would listen to a `window` that is not there.
  if (SERVER) return;
  let byKey = bridges.get(owner);
  if (!byKey) bridges.set(owner, (byKey = new Map()));
  let bridge = byKey.get(key);
  if (!bridge) byKey.set(key, (bridge = { version: signal(0), read, stop: undefined, dead: gone.has(owner) }));
  bridge.read = read;
  // Angular follows this. What was read while hydrating is read again after it, though core saw no change.
  if (isHydrating()) {
    bridge.version();
    stood.add(bridge);
  } else followWhole(bridge.version);
  if (!bridge.stop && !bridge.dead) start(bridge);
}

function start(bridge: Bridge): void {
  let first = true;
  bridge.stop = graphEffect(() => {
    bridge.read();
    if (first) first = false;
    // The core effect saw a change: tell Angular.
    else untracked(() => untrack(() => bridge.version.update((n) => n + 1)));
  });
}

const reads = new Set<PropertyKey>([Symbol.toPrimitive, Symbol.iterator]);

/**
 * `target`, with every read that is not a write going through the bridge. `representative`
 * reads what changes when anything of the object does. Members for which `isWrite` is true
 * are passed on as they are.
 */
export function bridged<T extends object>(
  target: T,
  representative: () => unknown,
  isWrite: (key: PropertyKey) => boolean = () => false,
): T {
  const sub = new WeakMap<object, object>();
  return new Proxy(target, {
    get(t, key) {
      const value: unknown = Reflect.get(t, key, t);
      // Unbound, so that it compares equal to the class.
      if (key === 'constructor') return value;
      if ((typeof key === 'symbol' && !reads.has(key)) || isWrite(key)) {
        return typeof value === 'function' ? value.bind(t) : value;
      }
      bridgeRead(t, 'all', representative);
      if (typeof value === 'function') return value.bind(t);
      // `url.searchParams` is an object of its own, with its own reads.
      if (value instanceof URLSearchParams) {
        let made = sub.get(value);
        if (!made) {
          // It stops with this object.
          let set = parts.get(t);
          if (!set) parts.set(t, (set = new Set()));
          set.add(value);
          if (gone.has(t)) gone.add(value);
          sub.set(value, (made = bridgedParams(value)));
        }
        return made;
      }
      return value;
    },
    set: (t, key, value) => Reflect.set(t, key, value, t),
  });
}

const paramWrites = new Set<PropertyKey>(['append', 'delete', 'set', 'sort']);

export function bridgedParams<T extends URLSearchParams>(params: T): T {
  return bridged(params, () => params.toString(), (key) => paramWrites.has(key));
}

/** When hydration is over: what was read during it is read again, and gives the real value. */
export function finishHydration(): void {
  const done = [...stood];
  stood.clear();
  for (const bridge of done) if (!bridge.dead) bridge.version.update((n) => n + 1);
}
