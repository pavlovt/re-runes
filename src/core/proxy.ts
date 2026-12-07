// Deep reactive proxies for plain objects and arrays, plus the two kinds of
// copies made from them: `snapshot` (for users) and `frozenSnapshot` (for render).

import { Signal, batch, currentObserver, isTracking, signal, untrack } from './graph';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

const META = Symbol('re-runes.meta');

export const SNAPSHOT_ERROR =
  're-runes: this value is a read-only snapshot. State read during render is frozen so that React ' +
  'can see what changed. Change the state itself, outside render: write `cart.items.push(x)` in the ' +
  'event handler instead of keeping `const items = cart.items` from render and calling `items.push(x)`.';

function refuse(): never {
  throw new Error(SNAPSHOT_ERROR);
}

// In development, a frozen object fails with our message instead of a bare TypeError.
const readOnly: ProxyHandler<object> = {
  set: refuse,
  defineProperty: refuse,
  deleteProperty: refuse,
};

let renderCheck: () => boolean = () => false;
let forcedFor: object | null = null;

/** Lets the React layer say whether a component is rendering. */
export function setRenderCheck(check: () => boolean): void {
  renderCheck = check;
}

/** Whether reads should return frozen snapshots instead of live state. */
export function snapshotMode(): boolean {
  // A derived or an effect reads live state even if it first runs during a
  // render: what it keeps is used outside that render too.
  const observer = currentObserver();
  return observer ? observer === forcedFor : renderCheck();
}

/** Makes the running computed, and only it, read snapshots. */
export function withSnapshots<T>(fn: () => T): T {
  const previous = forcedFor;
  forcedFor = currentObserver();
  try {
    return fn();
  } finally {
    forcedFor = previous;
  }
}

interface Meta {
  /** Our own copy of the object. Children are proxied in place on first read. */
  target: object;
  props: Map<PropertyKey, Signal<number>>;
  keys: Signal<number>;
  /** Changes when this object or anything below it changes. */
  version: Signal<number>;
  /** Proxies holding this one, with the number of properties that do. */
  parents: Map<Meta, number>;
  frozen: { version: number; value: object } | null;
}

function metaOf(value: unknown): Meta | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  return (value as { [META]?: Meta })[META];
}

function isPlain(value: unknown): value is object {
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function emptyLike(source: object): object {
  return Array.isArray(source)
    ? new Array(source.length)
    : Object.create(Object.getPrototypeOf(source));
}

// Copying keeps the caller's object (a prop, say, or a frozen snapshot) unchanged.
function copy(source: object): object {
  const target = emptyLike(source);
  for (const key of Reflect.ownKeys(source)) {
    if (key === 'length' && Array.isArray(source)) continue;
    const descriptor = Reflect.getOwnPropertyDescriptor(source, key)!;
    if ('value' in descriptor) descriptor.writable = true;
    descriptor.configurable = true;
    Reflect.defineProperty(target, key, descriptor);
  }
  return target;
}

function bump(s: Signal<number> | undefined): void {
  s?.set(s.peek() + 1);
}

function invalidate(meta: Meta, seen = new Set<Meta>()): void {
  if (seen.has(meta)) return;
  seen.add(meta);
  bump(meta.version);
  for (const parent of meta.parents.keys()) invalidate(parent, seen);
}

function link(value: unknown, parent: Meta): void {
  const child = metaOf(value);
  if (child) child.parents.set(parent, (child.parents.get(parent) ?? 0) + 1);
}

function unlink(value: unknown, parent: Meta): void {
  const child = metaOf(value);
  if (!child) return;
  const count = child.parents.get(parent) ?? 0;
  if (count > 1) child.parents.set(parent, count - 1);
  else child.parents.delete(parent);
}

function ownValue(target: object, key: PropertyKey): unknown {
  return Reflect.getOwnPropertyDescriptor(target, key)?.value;
}

/** The value of a data property, proxying it on first use. */
function child(meta: Meta, key: PropertyKey): unknown {
  const descriptor = Reflect.getOwnPropertyDescriptor(meta.target, key)!;
  const value = descriptor.value;
  if (!descriptor.writable || !isPlain(value) || metaOf(value)) return value;
  const wrapped = createProxy(value);
  (meta.target as Record<PropertyKey, unknown>)[key] = wrapped;
  link(wrapped, meta);
  return wrapped;
}

function trackKey(meta: Meta, key: PropertyKey): void {
  if (!isTracking()) return;
  let s = meta.props.get(key);
  if (!s) meta.props.set(key, (s = signal(0)));
  s.get();
}

function trackKeys(meta: Meta): void {
  if (isTracking()) meta.keys.get();
}

type Method = (this: unknown, ...args: unknown[]) => unknown;

// Without these wrappers an effect that pushes would depend on `length` and
// loop, and one splice would notify many times.
const arrayMutators = new Map<unknown, Method>(
  (['copyWithin', 'fill', 'pop', 'push', 'reverse', 'shift', 'sort', 'splice', 'unshift'] as const).map(
    (name) => {
      const method = Array.prototype[name] as unknown as Method;
      return [
        method,
        function (this: unknown, ...args: unknown[]) {
          return batch(() => untrack(() => method.apply(this, args)));
        },
      ];
    },
  ),
);

function handlers(meta: Meta): ProxyHandler<object> {
  return {
    get(target, key, receiver) {
      if (key === META) return meta;
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (!descriptor) {
        // Inherited members are not state; a missing key may appear later.
        if (!(key in target)) trackKey(meta, key);
        const value = Reflect.get(target, key, receiver);
        return (Array.isArray(target) && arrayMutators.get(value)) || value;
      }
      trackKey(meta, key);
      if (!('value' in descriptor)) return Reflect.get(target, key, receiver);
      const value = child(meta, key);
      return snapshotMode() ? frozenSnapshot(value) : value;
    },

    has(target, key) {
      trackKeys(meta);
      return Reflect.has(target, key);
    },

    ownKeys(target) {
      trackKeys(meta);
      return Reflect.ownKeys(target);
    },

    getOwnPropertyDescriptor(target, key) {
      trackKeys(meta);
      return Reflect.getOwnPropertyDescriptor(target, key);
    },

    // Writing must not subscribe the writer; the work happens in defineProperty.
    set(target, key, value, receiver) {
      return batch(() => untrack(() => Reflect.set(target, key, value, receiver)));
    },

    defineProperty(target, key, descriptor) {
      const existed = Reflect.getOwnPropertyDescriptor(target, key);
      const oldValue = existed?.value;
      const oldLength = Array.isArray(target) ? target.length : 0;
      // Shrinking an array drops elements without calling deleteProperty.
      const dropped: [string, unknown][] = [];
      if (Array.isArray(target) && key === 'length') {
        for (let i = descriptor.value; i < oldLength; i++) {
          if (i in target) dropped.push([String(i), ownValue(target, String(i))]);
        }
      }
      if (!Reflect.defineProperty(target, key, descriptor)) return false;

      const newValue = ownValue(target, key);
      if (existed && 'value' in descriptor && Object.is(oldValue, newValue)) return true;

      batch(() => {
        if (Array.isArray(target) && key !== 'length' && target.length !== oldLength) {
          bump(meta.props.get('length'));
        }
        unlink(oldValue, meta);
        link(newValue, meta);
        for (const [index, value] of dropped) {
          unlink(value, meta);
          bump(meta.props.get(index));
        }
        bump(meta.props.get(key));
        if (!existed || dropped.length > 0) bump(meta.keys);
        invalidate(meta);
      });
      return true;
    },

    deleteProperty(target, key) {
      if (!Object.prototype.hasOwnProperty.call(target, key)) return true;
      const oldValue = ownValue(target, key);
      if (!Reflect.deleteProperty(target, key)) return false;
      batch(() => {
        unlink(oldValue, meta);
        bump(meta.props.get(key));
        bump(meta.keys);
        invalidate(meta);
      });
      return true;
    },
  };
}

function createProxy(source: object): object {
  const meta: Meta = {
    target: copy(source),
    props: new Map(),
    keys: signal(0),
    version: signal(0),
    parents: new Map(),
    frozen: null,
  };
  // Proxies that were already inside the source object.
  for (const key of Reflect.ownKeys(meta.target)) link(ownValue(meta.target, key), meta);
  return new Proxy(meta.target, handlers(meta));
}

/** Plain objects and arrays become deeply reactive; anything else is returned as is. */
export function proxy<T>(value: T): T {
  if (!isPlain(value) || metaOf(value)) return value;
  return createProxy(value) as T;
}

export function isProxy(value: unknown): boolean {
  return metaOf(value) !== undefined;
}

class StateSignal<T> extends Signal<T> {
  constructor(value: T) {
    super(proxy(value));
  }

  override set(next: T): T {
    super.set(proxy(next));
    return next;
  }
}

/** A signal whose value is deeply reactive. */
export function state<T>(value: T): Signal<T> {
  return new StateSignal(value);
}

/** A signal with no proxy: only assigning a new value notifies. */
export function raw<T>(value: T): Signal<T> {
  return signal(value);
}

/** A deep, mutable, plain copy. */
export function snapshot<T>(value: T): T {
  const seen = new Map<object, object>();
  const visit = (current: unknown): unknown => {
    if (!isPlain(current)) return current;
    const done = seen.get(current);
    if (done) return done;
    const out = emptyLike(current);
    seen.set(current, out);
    for (const key of Reflect.ownKeys(current)) {
      if (!Object.prototype.propertyIsEnumerable.call(current, key)) continue;
      Reflect.defineProperty(out, key, {
        value: visit(Reflect.get(current, key)),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return out;
  };
  return visit(value) as T;
}

function freeze(meta: Meta, building: Map<Meta, object>): object {
  const version = meta.version.peek();
  if (meta.frozen?.version === version) return meta.frozen.value;
  const cycle = building.get(meta);
  if (cycle) return cycle;

  const { target } = meta;
  const out = emptyLike(target);
  const view = DEV ? new Proxy(out, readOnly) : out;
  building.set(meta, view);
  for (const key of Reflect.ownKeys(target)) {
    const descriptor = Reflect.getOwnPropertyDescriptor(target, key)!;
    if (!descriptor.enumerable) continue;
    if ('value' in descriptor) {
      const value = child(meta, key);
      const nested = metaOf(value);
      descriptor.value = nested ? freeze(nested, building) : value;
    }
    Reflect.defineProperty(out, key, descriptor);
  }
  Object.freeze(out);
  meta.frozen = { version, value: view };
  return view;
}

/**
 * Like frozenSnapshot, but also reaches proxies held in plain arrays and objects,
 * such as the list a `$derived` builds with `filter`. A value holding no state is
 * returned unchanged; proxies inside a Map or a class instance are not reached.
 */
export function frozenView<T>(value: T): T {
  const done = new Map<object, unknown>();
  const visit = (current: unknown): unknown => {
    if (metaOf(current)) return frozenSnapshot(current);
    // Frozen already: snapshots are.
    if (!isPlain(current) || Object.isFrozen(current)) return current;
    if (done.has(current)) return done.get(current);

    const out = emptyLike(current);
    const view = DEV ? new Proxy(out, readOnly) : out;
    done.set(current, view);
    let replaced = false;
    for (const key of Reflect.ownKeys(current)) {
      const descriptor = Reflect.getOwnPropertyDescriptor(current, key)!;
      if ('value' in descriptor) {
        const next = visit(descriptor.value);
        replaced ||= !Object.is(next, descriptor.value);
        descriptor.value = next;
      }
      Reflect.defineProperty(out, key, descriptor);
    }
    if (!replaced) {
      done.set(current, current);
      return current;
    }
    Object.freeze(out);
    return view;
  };
  return visit(value) as T;
}

/** Changes whenever anything in or below this proxy changes. */
export function proxyVersion(value: unknown): Signal<number> | undefined {
  return metaOf(value)?.version;
}

/**
 * The immutable view of a proxy that components see during render. Unchanged
 * parts keep their reference. Reading it subscribes to any change below `value`.
 */
export function frozenSnapshot<T>(value: T): T {
  const meta = metaOf(value);
  if (!meta) return value;
  meta.version.get();
  return untrack(() => freeze(meta, new Map())) as T;
}
