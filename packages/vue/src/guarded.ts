// What the compiled code of a server build imports instead of `ref`, `shallowRef` and `reactive`
// from `vue`: the same, with a check on every write. State that was made before any request
// (in a module) is shared by every request, and a write to it while a request renders is refused
// (`@re-runes/core`, `guard.ts`). A request is rendering while a component is: Vue knows the
// instance that runs `setup` and `render`. In the browser nothing here is used: the plugin picks
// this module only for the server build, and `ReactiveMap` and `ReactiveSet` call `guard` on a server only.

import { checkWrite, created, inherit, SERVER, setServerRenderCheck } from '@re-runes/core';
import { customRef, getCurrentInstance, isRef, reactive as vueReactive, isReactive, type Ref, type ShallowRef, type UnwrapNestedRefs } from 'vue';

export { computed, markRaw } from 'vue';
// The server build marks the body of each module (`moduleMarkers` of the compiler), see core's `guard.ts`.
export { moduleEnd, moduleResume, moduleStart, moduleWait } from '@re-runes/core';

if (SERVER) setServerRenderCheck(() => getCurrentInstance() !== null);

const views = new WeakMap<object, object>();
const COLLECTION_WRITES = new Set<PropertyKey>(['set', 'add', 'delete', 'clear']);
// Of a Map, and written only when the key is missing.
const INSERTS = new Set<PropertyKey>(['getOrInsert', 'getOrInsertComputed']);
const ITERATORS = new Set<PropertyKey>(['values', 'entries', 'keys', Symbol.iterator]);

/**
 * Vue's reactive object, with a check on a write. What a read, a method or an iterator gives is
 * checked too: an item of a collection or an array is wrapped when it is reached, with the state of
 * its parent. `toRaw` and `markRaw` give what Vue wraps, which is not checked.
 */
export function guard<T extends object>(inner: T, parent?: object): T {
  const known = views.get(inner);
  if (known) return known as T;
  const collection = inner instanceof Map || inner instanceof Set || inner instanceof WeakMap || inner instanceof WeakSet;
  const array = Array.isArray(inner);
  const wrap = (value: unknown): unknown => (value !== null && typeof value === 'object' && isReactive(value) ? guard(value, view) : value);
  // What the iterator of Vue gives: closed with it, as `for...of` closes a generator.
  function* iterate(it: Iterable<unknown>, pairs: boolean) {
    for (const item of it) yield pairs ? (item as unknown[]).map(wrap) : wrap(item);
  }
  /** A method that reads: its callbacks get the guarded items, and so does what it returns. */
  const read = (method: Function, self: unknown, key: PropertyKey, args: unknown[]) => {
    const result = Reflect.apply(
      method,
      self,
      args.map((arg) => (typeof arg === 'function' ? function (this: unknown, ...given: unknown[]) { return arg.apply(this, given.map(wrap)); } : arg)),
    );
    if (ITERATORS.has(key)) return iterate(result as Iterable<unknown>, key === 'entries' || (key === Symbol.iterator && inner instanceof Map));
    // A new array of the items (`filter`, `concat`, `toSorted`) has its items checked.
    return Array.isArray(result) && !isReactive(result) ? result.map(wrap) : wrap(result);
  };
  const view: T = new Proxy(inner, {
    get(target, key, receiver) {
      // The receiver is the view, so that a getter that writes is checked. A collection's methods
      // need the object of Vue as their `this`.
      const value = Reflect.get(target, key, collection ? target : receiver);
      if (typeof value !== 'function' || !(collection || array) || key === 'constructor') return wrap(value);
      if (!collection) return function (this: unknown, ...args: unknown[]) { return read(value, this, key, args); };
      if (INSERTS.has(key)) {
        // Written by the method itself, which a Vue proxy does not take as its `this`: it is done with `has`, `get` and `set`.
        const map = target as unknown as Map<unknown, unknown>;
        return (k: unknown, v: unknown) => {
          if (!map.has(k)) {
            checkWrite(view);
            map.set(k, key === 'getOrInsert' ? v : (v as (k: unknown) => unknown)(k));
          }
          return wrap(map.get(k));
        };
      }
      return COLLECTION_WRITES.has(key)
        ? (...args: unknown[]) => {
            checkWrite(view);
            const result = Reflect.apply(value, target, args);
            return result === target ? view : result;
          }
        : (...args: unknown[]) => read(value, target, key, args);
    },
    set(target, key, value) {
      checkWrite(view);
      return Reflect.set(target, key, value);
    },
    deleteProperty(target, key) {
      checkWrite(view);
      return Reflect.deleteProperty(target, key);
    },
    defineProperty(target, key, descriptor) {
      checkWrite(view);
      return Reflect.defineProperty(target, key, descriptor);
    },
    setPrototypeOf(target, prototype) {
      checkWrite(view);
      return Reflect.setPrototypeOf(target, prototype);
    },
    preventExtensions(target) {
      checkWrite(view);
      return Reflect.preventExtensions(target);
    },
  });
  views.set(inner, view);
  views.set(view, view);
  if (parent) inherit(parent, view);
  else created(view);
  return view;
}

export function reactive<T extends object>(initial: T): UnwrapNestedRefs<T> {
  const state = vueReactive(initial);
  return (state === (initial as unknown) ? state : guard(state)) as UnwrapNestedRefs<T>;
}

function handle<T>(initial: T, convert: (value: T) => T): Ref<T> {
  let value = convert(initial);
  const ref: Ref<T> = customRef((track, trigger) => ({
    get() {
      track();
      return value;
    },
    set(next: T) {
      checkWrite(ref);
      const converted = convert(next);
      if (Object.is(converted, value)) return;
      value = converted;
      trigger();
    },
  }));
  created(ref);
  return ref;
}

export function ref<T>(initial: T): Ref<T> {
  // Vue's `ref` of a ref is that ref.
  if (isRef(initial)) return initial as Ref<T>;
  return handle(initial, (value) => (value !== null && typeof value === 'object' ? (reactive(value as object) as T) : value));
}

export function shallowRef<T>(initial: T): ShallowRef<T> {
  return handle(initial, (value) => value) as ShallowRef<T>;
}
