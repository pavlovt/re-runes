// Lets Vue follow what `@re-runes/core` builds on its own signal graph: `ReactiveDate`,
// `persisted`, `MediaQuery` and the like. A read that Vue makes also reads a ref that
// a core effect bumps when the value changes.
//
// Vue has no hook for "nothing reads it any more", and a read during render has no
// scope or instance to tie a release to. So the core effect lives as long as the
// scope that was current when the object was made (a component's `setup`), and for
// ever for an object made at module level.

import { getCurrentInstance, getCurrentScope, onScopeDispose, shallowRef, type ShallowRef } from 'vue';
import { graphEffect, isHydrating, SERVER, setHydratingCheck, untrack } from '@re-runes/core';

interface Bridge {
  version: ShallowRef<number>;
  read: () => unknown;
  stop: (() => void) | undefined;
  dead: boolean;
}

// Read while hydrating, so that they gave what the server gave.
const stood = new Set<Bridge>();

/** `mount()` of an app made with `hydration` is running, or has just returned. */
let appHydrating = false;
export function setAppHydrating(value: boolean): void {
  appHydrating = value;
}

/**
 * The component that is being set up or rendered is being hydrated: its element is the one the
 * server made, and it is not mounted yet. A component with an async `setup` under `<Suspense>`
 * is, after `mount()` has returned.
 */
function componentHydrating(): boolean {
  const instance = getCurrentInstance();
  return !!instance && !instance.isMounted && !!instance.vnode.el;
}

setHydratingCheck((app) => app || componentHydrating());

let lateScheduled = false;
/** A component that hydrated after the app did reads again once it has rendered. */
function finishLate(): void {
  if (lateScheduled) return;
  lateScheduled = true;
  void Promise.resolve().then(() => {
    lateScheduled = false;
    if (!appHydrating) finishHydration();
  });
}

const bridges = new WeakMap<object, Map<PropertyKey, Bridge>>();
/** An owner's own objects, such as the `searchParams` of a URL: they stop with it. */
const parts = new WeakMap<object, Set<object>>();
/** Owners whose scope has ended: a bridge made for one afterwards does not start. */
const gone = new WeakSet<object>();

function release(owner: object): void {
  gone.add(owner);
  for (const bridge of bridges.get(owner)?.values() ?? []) {
    bridge.stop?.();
    bridge.stop = undefined;
    bridge.dead = true;
  }
  for (const part of parts.get(owner) ?? []) release(part);
}

/** Call where the owner is made. Its bridges stop with the component that made it. */
export function bridgeOwner<T extends object>(owner: T): T {
  if (getCurrentScope()) onScopeDispose(() => release(owner));
  return owner;
}

/** `part` is released with `owner`. */
function adopt(owner: object, part: object): void {
  let set = parts.get(owner);
  if (!set) parts.set(owner, (set = new Set()));
  set.add(part);
  if (gone.has(owner)) gone.add(part);
}

/**
 * Makes the Vue effect that runs this follow what `read` reads from core state. `read` runs in the
 * core effect, once at the start and once for each change, not for each read here: a read of a
 * large value would otherwise copy it every time.
 */
export function bridgeRead(owner: object, key: PropertyKey, read: () => unknown): void {
  // Nothing follows a value on the server, and starting to would listen to a `window` that is not there.
  if (SERVER) return;
  let byKey = bridges.get(owner);
  if (!byKey) bridges.set(owner, (byKey = new Map()));
  let bridge = byKey.get(key);
  if (!bridge) byKey.set(key, (bridge = { version: shallowRef(0), read, stop: undefined, dead: gone.has(owner) }));
  bridge.read = read;
  bridge.version.value; // Vue follows this
  if (isHydrating()) {
    stood.add(bridge);
    if (!appHydrating) finishLate();
  }
  if (!bridge.stop && !bridge.dead) start(bridge);
}

function start(bridge: Bridge): void {
  let first = true;
  bridge.stop = graphEffect(() => {
    bridge.read();
    if (first) first = false;
    // The core effect saw a change: tell Vue.
    else untrack(() => void bridge.version.value++);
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
      // Unbound: a bound copy is a new function on each read, and libraries compare constructors.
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
          adopt(t, value);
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
  for (const bridge of done) if (!bridge.dead) bridge.version.value++;
}
