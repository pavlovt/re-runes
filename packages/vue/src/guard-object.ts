// The guard of an object that Vue makes reactive: the same object, with a check on a write, and on
// what a read gives. Used by `guarded.ts` (the server build of state) and, through `follows.ts`, by
// `ReactiveMap` and `ReactiveSet`. Not an entry of the package.
import { checkWrite, created, inherit } from '@re-runes/core';
import { isReactive } from 'vue';

const views = new WeakMap<object, object>();

/** Whether a value is a guard made here. */
export const isGuard = (value: unknown): boolean => views.get(value as object) === value;
const COLLECTION_WRITES = new Set<PropertyKey>(['set', 'add', 'delete', 'clear']);
// Methods whose first argument is a callback that is given items.
const CALLBACKS = new Set<PropertyKey>(['forEach', 'map', 'filter', 'find', 'findIndex', 'findLast', 'findLastIndex', 'some', 'every', 'flatMap', 'reduce', 'reduceRight', 'sort', 'toSorted']);
// What they return is made of what the callback returned, not of items of this array.
const MADE = new Set<PropertyKey>(['map', 'flatMap', 'reduce', 'reduceRight']);
// What Vue does for a collection itself; any other function is a method of a subclass, and is called on the view.
const OF_VUE = new Set<PropertyKey>(['get', 'set', 'add', 'has', 'delete', 'clear', 'forEach', 'keys', 'values', 'entries', Symbol.iterator]);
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
  /** A method that reads: the items that its callback gets, and what it returns of this object's items, are guarded. */
  const read = (method: Function, self: unknown, key: PropertyKey, args: unknown[]) => {
    const [first, ...others] = args;
    // Only the callback: a function that is a value or a key (`includes(fn)`, `map.get(A)`) stays as it is.
    // The accumulator of `reduce` is not an item.
    const skip = key === 'reduce' || key === 'reduceRight' ? 0 : -1;
    const given = CALLBACKS.has(key) && typeof first === 'function'
      ? [function (this: unknown, ...items: unknown[]) { return first.apply(this, items.map((item, i) => (i === skip ? item : wrap(item)))); }, ...others]
      : args;
    const result = Reflect.apply(method, self, given);
    if (ITERATORS.has(key)) return iterate(result as Iterable<unknown>, key === 'entries' || (key === Symbol.iterator && inner instanceof Map));
    if (MADE.has(key)) return result;
    // Of a new array (`filter`, `slice`, `toSorted`) the items are this array's; of `concat`, the first ones only.
    if (Array.isArray(result) && !isReactive(result)) return result.map((item, i) => (key === 'concat' && i >= (inner as unknown[]).length ? item : wrap(item)));
    return wrap(result);
  };
  const view: T = new Proxy(inner, {
    get(target, key, receiver) {
      // The receiver is the view, so that a getter that writes is checked. A collection's methods
      // need the object of Vue as their `this`.
      const value = Reflect.get(target, key, collection ? target : receiver);
      if (typeof value !== 'function' || !(collection || array) || key === 'constructor') return wrap(value);
      // An item of an array that is a function; a method of a subclass of a collection: as they are.
      if (array ? !(key in Array.prototype) : !OF_VUE.has(key)) return value;
      if (!collection) return function (this: unknown, ...args: unknown[]) { return read(value, this, key, args); };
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
