// Deep reactive proxies for plain objects and arrays, and the fields of class
// instances, plus the two kinds of copies made from them: `snapshot` (for users)
// and `frozenSnapshot` (for render).

import {
  type Cleanup,
  Signal,
  WatchedSignal,
  batch,
  computed,
  currentObserver,
  isTracking,
  signal,
  untrack,
} from './graph';
import { checkWrite, created, inherit, inModule, isShared } from './guard';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

const META = Symbol('re-runes.meta');

/** In development: what a source of a proxy or an instance stands for, for $inspect.trace. */
const sourceNames = new WeakMap<object, () => [name: string, value: unknown]>();

function nameSource(source: object, describe: () => [string, unknown]): void {
  if (DEV) sourceNames.set(source, describe);
}

/** The name and current value of what a source stands for, if it is part of state. */
export function describeSource(source: object): [name: string, value: unknown] | undefined {
  return sourceNames.get(source)?.();
}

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
/** Whether a component renders, which module code that makes state is not part of. */
const rendering = () => !inModule() && renderCheck();
let forcedFor: object | null = null;

/** Lets the React layer say whether a component is rendering. */
export function setRenderCheck(check: () => boolean): void {
  renderCheck = check;
}

/** What a read of state names: a key of an object, or the signal of a class field. */
export type ReadKey = PropertyKey | Signal<unknown>;

// In development, told of each read of live state while a component renders, so
// that it can warn about one that the component does not follow.
let readHook: ((owner: object, key: ReadKey) => void) | null = null;

export function setReadHook(hook: typeof readHook): void {
  readHook = hook;
}

/**
 * Whether a read of `key` of `owner` (as given to the read hook) is followed by
 * something in one of `seen`: the key's own signal, or the deep version of the
 * object or of any object above it.
 */
export function isFollowed(owner: object, key: ReadKey, seen: readonly Map<unknown, number>[]): boolean {
  const meta = owner as Meta;
  const own = typeof key === 'object' ? key : meta.props.get(key);
  return seen.some(
    (held) =>
      (own !== undefined && held.has(own)) ||
      visitAncestors(meta, (m) => held.has(m.version)),
  );
}

/** What a read names, for a message. */
export function readName(owner: object, key: ReadKey): string {
  if (typeof key === 'object') return describeSource(key)?.[0] ?? 'a field';
  return String(key);
}

/** Whether reads should return frozen snapshots instead of live state. */
export function snapshotMode(): boolean {
  // A derived or an effect reads live state even if it first runs during a
  // render: what it keeps is used outside that render too.
  const observer = currentObserver();
  return observer ? observer === forcedFor : rendering();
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
  /** Our own copy of the object, with children proxied in place on first read.
   *  For a class instance, the instance itself. */
  target: object;
  /** What state holds: the proxy, or the instance. */
  self: object;
  ref: WeakRef<Meta>;
  props: Map<PropertyKey, Signal<number>>;
  keys: Signal<number>;
  /** Changes when this object or anything below it changes. */
  version: Signal<number>;
  /** Proxies holding this one, with the number of properties that do. */
  parents: Map<WeakRef<Meta>, number>;
  frozen: { version: number; value: object } | null;
  /** Shared within one `proxy()` tree: each plain source object to its meta, and the tree's root. */
  seen?: WeakMap<object, WeakRef<Meta>>;
  root?: WeakRef<Meta>;
  /** Set for an instance of a class with rune fields: its public ones. */
  fields?: Map<string, { get(): unknown; peek(): unknown }>;
  /** Called after each change of this object or anything below it. */
  onChange?: () => void;
}

function metaOf(value: unknown): Meta | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  return (value as { [META]?: Meta })[META];
}

/** The state each frozen snapshot was taken of. */
const frozenFrom = new WeakMap<object, Meta>();

/** The instance itself, for a view of it: state never holds views. */
export function unview(value: unknown): unknown {
  const meta = metaOf(value);
  return meta?.fields ? meta.target : value;
}

/**
 * The state itself, for a view or a snapshot of it from render, so that it can
 * be found by identity. Anything else is returned as is.
 */
export function stateOf(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  return frozenFrom.get(value)?.self ?? unview(value);
}

export function isPlain(value: unknown): value is object {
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
    if ('value' in descriptor) {
      descriptor.writable = true;
      descriptor.value = unview(descriptor.value);
    }
    descriptor.configurable = true;
    Reflect.defineProperty(target, key, descriptor);
  }
  return target;
}

function bump(s: Signal<number> | undefined): void {
  s?.set(s.peek() + 1);
}

class PropSignal extends Signal<number> {
  private unwatchedAt = -1;

  constructor(
    private readonly props: Map<PropertyKey, Signal<number>>,
    private readonly key: PropertyKey,
    private readonly metaVersion: Signal<number>,
  ) {
    super(0);
  }

  override refresh(): void {
    if (this.unwatchedAt !== -1 && this.metaVersion.peek() !== this.unwatchedAt) {
      this.unwatchedAt = -1;
      this.bumpVersion();
    }
  }

  protected override watched(): void {
    if (this.unwatchedAt === -1) return;
    const version = this.unwatchedAt;
    this.unwatchedAt = -1;
    if (!this.props.has(this.key) && this.metaVersion.peek() === version) {
      this.props.set(this.key, this);
    } else {
      this.bumpVersion();
    }
  }

  protected override unwatched(): void {
    if (this.props.get(this.key) === this) {
      this.props.delete(this.key);
      this.unwatchedAt = this.metaVersion.peek();
    } else {
      this.bumpVersion();
    }
  }
}

function propSignal(meta: Meta, key: PropertyKey): Signal<number> {
  let s = meta.props.get(key);
  if (!s) {
    meta.props.set(key, (s = new PropSignal(meta.props, key, meta.version)));
    nameSource(s, () => [String(key), snapshot(Reflect.get(meta.target, key))]);
  }
  return s;
}

function dropProp(meta: Meta, key: PropertyKey): void {
  const s = meta.props.get(key);
  if (!s) return;
  bump(s);
  if (s.subs.size === 0) meta.props.delete(key);
}

function invalidate(meta: Meta, seen = new Set<Meta>()): void {
  if (seen.has(meta)) return;
  seen.add(meta);
  meta.frozen = null;
  bump(meta.version);
  meta.onChange?.();
  for (const ref of meta.parents.keys()) {
    const parent = ref.deref();
    if (!parent) {
      meta.parents.delete(ref);
      continue;
    }
    invalidate(parent, seen);
  }
}

function link(value: unknown, parent: Meta): void {
  const child = metaOf(value);
  // On the server, what one request holds shared state in is not remembered by it.
  if (!child || (isShared(child) && !isShared(parent))) return;
  child.parents.set(parent.ref, (child.parents.get(parent.ref) ?? 0) + 1);
}

function unlink(value: unknown, parent: Meta): void {
  const child = metaOf(value);
  if (!child) return;
  const count = child.parents.get(parent.ref) ?? 0;
  if (count > 1) child.parents.set(parent.ref, count - 1);
  else child.parents.delete(parent.ref);
}

function ownValue(target: object, key: PropertyKey): unknown {
  return Reflect.getOwnPropertyDescriptor(target, key)?.value;
}

const warned = new WeakSet<object>();

/** In development, names a built-in Map or Set held in deep state, once. */
function warnBuiltIn(value: unknown): void {
  if (!DEV || !(value instanceof Map || value instanceof Set) || metaOf(value)) return;
  if (warned.has(value)) return;
  warned.add(value);
  const kind = value instanceof Map ? 'Map' : 'Set';
  console.warn(
    `re-runes: a ${kind} in $state is not reactive, so changes inside it are not seen. Use ` +
      `Reactive${kind} from '@re-runes/react/reactivity', or assign a new ${kind} to change it.`,
  );
}

/** Walks `meta` and its live ancestors while lazily pruning collected parent refs. */
function visitAncestors(meta: Meta, visit: (ancestor: Meta) => boolean): boolean {
  const visited = new Set<Meta>();
  const stack: Meta[] = [meta];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    if (visit(current)) return true;
    for (const ref of current.parents.keys()) {
      const parent = ref.deref();
      if (!parent) {
        current.parents.delete(ref);
        continue;
      }
      if (!visited.has(parent)) stack.push(parent);
    }
  }
  return false;
}

function inTree(meta: Meta, root: Meta): boolean {
  if (meta === root) return true;
  if (meta.parents.size === 0) return false;
  return visitAncestors(meta, (ancestor) => ancestor === root);
}

function sharesLiveAncestor(a: Meta, b: Meta): boolean {
  const ancestors = new Set<Meta>();
  visitAncestors(b, (ancestor) => {
    ancestors.add(ancestor);
    return false;
  });
  return visitAncestors(a, (ancestor) => ancestors.has(ancestor));
}

/** The value of a data property, proxying it on first use. */
function child(meta: Meta, key: PropertyKey): unknown {
  const descriptor = Reflect.getOwnPropertyDescriptor(meta.target, key)!;
  const value = descriptor.value;
  warnBuiltIn(value);
  if (!descriptor.writable || !isPlain(value) || metaOf(value)) return value;
  // Reuse an object seen earlier in this `proxy()` tree only if it is still attached, so
  // shared references and cycles stay identical without resurrecting detached proxies.
  const existingMeta = meta.seen!.get(value)?.deref();
  if (existingMeta) {
    const root = meta.root?.deref();
    if (root ? inTree(existingMeta, root) : sharesLiveAncestor(existingMeta, meta)) {
      const existing = existingMeta.self;
      (meta.target as Record<PropertyKey, unknown>)[key] = existing;
      link(existing, meta);
      return existing;
    }
  }
  const wrapped = createProxy(value, meta);
  (meta.target as Record<PropertyKey, unknown>)[key] = wrapped;
  link(wrapped, meta);
  return wrapped;
}

function trackKey(meta: Meta, key: PropertyKey): void {
  if (isTracking()) propSignal(meta, key).get();
}

function trackKeys(meta: Meta): void {
  if (isTracking()) meta.keys.get();
}

type Method = (this: unknown, ...args: unknown[]) => unknown;

// Without these wrappers an effect that pushes would depend on `length` and
// loop, and one splice would notify many times.
const arrayMethods = new Map<unknown, Method>(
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

/** The state `value` is a view or snapshot of, as the array being searched holds it. */
function searchable(value: unknown): unknown {
  const state = stateOf(value);
  return snapshotMode() ? frozenSnapshot(state) : state;
}

// A snapshot from render stands for its state, so `list.indexOf(todo)` in a
// handler finds the item that render showed.
for (const name of ['includes', 'indexOf', 'lastIndexOf'] as const) {
  const method = Array.prototype[name] as unknown as Method;
  arrayMethods.set(method, function (this: unknown, ...args: unknown[]) {
    return method.call(this, searchable(args[0]), ...args.slice(1));
  });
}

function handlers(meta: Meta): ProxyHandler<object> {
  return {
    get(target, key, receiver) {
      if (key === META) return meta;
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (!descriptor) {
        // Inherited members are not state; a missing key may appear later.
        if (!(key in target)) trackKey(meta, key);
        const value = Reflect.get(target, key, receiver);
        return (Array.isArray(target) && arrayMethods.get(value)) || value;
      }
      trackKey(meta, key);
      if (!('value' in descriptor)) return Reflect.get(target, key, receiver);
      const value = child(meta, key);
      if (!snapshotMode()) return value;
      if (DEV) readHook?.(meta, key);
      return frozenSnapshot(value);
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
      checkWrite(meta);
      const existed = Reflect.getOwnPropertyDescriptor(target, key);
      const oldValue = existed?.value;
      const oldLength = Array.isArray(target) ? target.length : 0;
      const kept =
        'value' in descriptor ? { ...descriptor, value: unview(descriptor.value) } : descriptor;

      // Reject non-configurable, non-writable properties holding a proxy so `get` in
      // snapshotMode never violates the Proxy invariant by returning a snapshot.
      const isAccessor =
        'get' in kept ||
        'set' in kept ||
        (existed !== undefined &&
          !('value' in existed) &&
          !('value' in kept) &&
          !('writable' in kept));
      if (!isAccessor) {
        const nextValue = 'value' in kept ? kept.value : existed?.value;
        const nextWritable =
          'writable' in kept
            ? Boolean(kept.writable)
            : existed && 'value' in existed
              ? Boolean(existed.writable)
              : false;
        const nextConfigurable =
          'configurable' in kept ? Boolean(kept.configurable) : existed ? Boolean(existed.configurable) : false;
        if (!nextConfigurable && !nextWritable && metaOf(nextValue) !== undefined) return false;
      }

      // Shrinking an array drops elements without calling deleteProperty.
      const dropped: [string, unknown][] = [];
      if (Array.isArray(target) && key === 'length' && 'value' in kept) {
        const nextLength = +(kept.value as number);
        kept.value = nextLength;
        if (nextLength >>> 0 === nextLength && nextLength < oldLength) {
          if (oldLength - nextLength <= 64) {
            for (let i = nextLength; i < oldLength; i++) {
              const k = String(i);
              if (Object.prototype.hasOwnProperty.call(target, k)) {
                dropped.push([k, ownValue(target, k)]);
              }
            }
          } else {
            for (const k of Reflect.ownKeys(target)) {
              if (typeof k !== 'string') continue;
              const idx = Number(k);
              if (idx >>> 0 === idx && idx >= nextLength && idx < oldLength && String(idx) === k) {
                dropped.push([k, ownValue(target, k)]);
              }
            }
          }
        }
      }

      if (!Reflect.defineProperty(target, key, kept)) return false;

      const after = Reflect.getOwnPropertyDescriptor(target, key);
      const newValue = after?.value;
      if (
        existed &&
        after &&
        'value' in existed &&
        'value' in after &&
        existed.enumerable === after.enumerable &&
        existed.writable === after.writable &&
        existed.configurable === after.configurable &&
        Object.is(existed.value, after.value)
      ) {
        return true;
      }

      batch(() => {
        if (Array.isArray(target) && key !== 'length' && target.length !== oldLength) {
          bump(meta.props.get('length'));
        }
        unlink(oldValue, meta);
        link(newValue, meta);
        for (const [index, value] of dropped) {
          unlink(value, meta);
          dropProp(meta, index);
        }
        bump(meta.props.get(key));
        if (
          !existed ||
          !after ||
          dropped.length > 0 ||
          existed.enumerable !== after.enumerable ||
          existed.writable !== after.writable ||
          existed.configurable !== after.configurable ||
          ('value' in existed) !== ('value' in after)
        ) {
          bump(meta.keys);
        }
        invalidate(meta);
      });
      return true;
    },

    deleteProperty(target, key) {
      if (!Object.prototype.hasOwnProperty.call(target, key)) return true;
      checkWrite(meta);
      const oldValue = ownValue(target, key);
      if (!Reflect.deleteProperty(target, key)) return false;
      batch(() => {
        unlink(oldValue, meta);
        dropProp(meta, key);
        bump(meta.keys);
        invalidate(meta);
      });
      return true;
    },

    preventExtensions: () => false,
    setPrototypeOf: () => false,
  };
}

function createMeta(
  target: object,
  seen?: WeakMap<object, WeakRef<Meta>>,
  fields?: Map<string, { get(): unknown; peek(): unknown }>,
): Meta {
  const meta: Meta = {
    target,
    self: target,
    ref: undefined as unknown as WeakRef<Meta>,
    props: new Map(),
    keys: signal(0),
    version: signal(0),
    parents: new Map(),
    frozen: null,
    seen,
    fields,
  };
  meta.ref = new WeakRef(meta);
  return meta;
}

function createProxy(source: object, up?: Meta): object {
  const target = copy(source);
  const seen = up ? up.seen! : new WeakMap<object, WeakRef<Meta>>();
  const meta = createMeta(target, seen);
  meta.root = up ? up.root! : meta.ref;
  if (up) inherit(up, meta);
  else created(meta);
  nameSource(meta.keys, () => ['keys', Reflect.ownKeys(meta.target)]);
  nameSource(meta.version, () => ['anything inside', snapshot(meta.self)]);
  // Proxies that were already inside the source object.
  for (const key of Reflect.ownKeys(meta.target)) link(ownValue(meta.target, key), meta);
  meta.self = new Proxy(meta.target, handlers(meta));
  seen.set(source, meta.ref);
  return meta.self;
}

/** Plain objects and arrays become deeply reactive; anything else is returned as is. */
export function proxy<T>(value: T): T {
  warnBuiltIn(value);
  if (!isPlain(value) || metaOf(value)) return value;
  return createProxy(value) as T;
}

export function isProxy(value: unknown): boolean {
  return metaOf(value) !== undefined;
}

class StateSignal<T> extends Signal<T> {
  constructor(value: T) {
    super(proxy(unview(value) as T));
  }

  override set(next: T): T {
    super.set(proxy(unview(next) as T));
    return next;
  }
}

/** A signal whose value is deeply reactive. */
export function state<T>(value: T): Signal<T> {
  const signal = new StateSignal(value);
  created(signal);
  return signal;
}

/** A signal with no proxy: only assigning a new value notifies. */
export function raw<T>(value: T): Signal<T> {
  const source = signal(value);
  created(source);
  return source;
}

/** How `snapshot` copies a reactive built-in. `keep` is given the copy at once. */
export const COPY = Symbol('re-runes.copy');
type Copy = (visit: (value: unknown) => unknown, keep: (copy: object) => void) => unknown;

const typedArraySlice = (
  Object.getPrototypeOf(Uint8Array.prototype) as { slice(this: ArrayBufferView): ArrayBufferView }
).slice;

/** A deep, mutable, plain copy. */
export function snapshot<T>(value: T): T {
  const seen = new Map<object, unknown>();
  const visit = (current: unknown): unknown => {
    if (typeof current !== 'object' || current === null) return current;
    if (seen.has(current)) return seen.get(current);
    const meta = metaOf(current);
    if (meta?.fields) return visitInstance(meta);
    const obj: unknown = current;
    if (isPlain(obj)) {
      const out = emptyLike(obj);
      seen.set(obj, out);
      for (const key of Reflect.ownKeys(obj)) {
        if (!Object.prototype.propertyIsEnumerable.call(obj, key)) continue;
        Reflect.defineProperty(out, key, {
          value: visit(Reflect.get(obj, key)),
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
      return out;
    }
    if (current instanceof Date) {
      const out = new Date(current.getTime());
      seen.set(current, out);
      return out;
    }
    if (current instanceof RegExp) {
      const out = new RegExp(current.source, current.flags);
      out.lastIndex = current.lastIndex;
      seen.set(current, out);
      return out;
    }
    if (current instanceof Map) {
      const out = new Map();
      seen.set(current, out);
      current.forEach((v, k) => out.set(visit(k), visit(v)));
      return out;
    }
    if (current instanceof Set) {
      const out = new Set();
      seen.set(current, out);
      current.forEach((v) => out.add(visit(v)));
      return out;
    }
    if (current instanceof DataView) {
      const out = new DataView(
        current.buffer.slice(current.byteOffset, current.byteOffset + current.byteLength),
      );
      seen.set(current, out);
      return out;
    }
    if (ArrayBuffer.isView(current)) {
      const out = typedArraySlice.call(current);
      seen.set(current, out);
      return out;
    }
    return current;
  };
  // What `toJSON` gives, or else the public rune fields and the own properties.
  const visitInstance = (meta: Meta): unknown => {
    const instance = meta.target as Record<string, unknown>;
    if (seen.has(instance)) return seen.get(instance);
    meta.version.get();
    const copy = (instance as { [COPY]?: Copy })[COPY];
    if (copy) return copy.call(instance, visit, (out) => seen.set(instance, out));
    const out: Record<string, unknown> = {};
    seen.set(instance, out);
    if (typeof instance.toJSON === 'function') {
      const raw = instance.toJSON();
      if (raw !== instance && unview(raw) !== instance) {
        const resolved = visit(raw);
        if (isPlain(resolved) && !Array.isArray(resolved)) {
          if (Object.getPrototypeOf(resolved) === null) Object.setPrototypeOf(out, null);
          for (const key of Reflect.ownKeys(resolved)) {
            Reflect.defineProperty(out, key, Reflect.getOwnPropertyDescriptor(resolved, key)!);
          }
          return out;
        }
        seen.set(instance, resolved);
        return resolved;
      }
    }
    for (const [name, source] of meta.fields!) out[name] = visit(source.get());
    for (const name of Object.keys(instance)) out[name] = visit(instance[name]);
    return out;
  };
  return visit(value) as T;
}

function freeze(meta: Meta, building: Map<Meta, object>): object {
  const version = meta.version.peek();
  if (meta.frozen?.version === version) return meta.frozen.value;
  if (meta.fields) {
    const value = instanceView(meta);
    meta.frozen = { version, value };
    return value;
  }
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
  frozenFrom.set(view, meta);
  return view;
}

/**
 * Like frozenSnapshot, but also reaches proxies held in plain arrays and objects,
 * such as the list a `$derived` builds with `filter`. A value holding no state is
 * returned unchanged; proxies inside a Map or a class instance are not reached.
 */
export function frozenView<T>(value: T): T {
  if (metaOf(value)) return frozenSnapshot(value) as T;
  // Frozen already: snapshots are.
  if (!isPlain(value) || Object.isFrozen(value)) return value;

  // Phase 1: find every plain object directly holding state (`seeds`) and reverse edges.
  const visited = new Set<object>([value]);
  const rev = new Map<object, object[]>();
  const seeds = new Set<object>();
  const stack: object[] = [value];
  while (stack.length > 0) {
    const node = stack.pop()!;
    for (const key of Reflect.ownKeys(node)) {
      const descriptor = Reflect.getOwnPropertyDescriptor(node, key);
      if (!descriptor || !('value' in descriptor)) continue;
      const held = descriptor.value;
      if (metaOf(held)) {
        seeds.add(node);
      } else if (isPlain(held) && !Object.isFrozen(held)) {
        let parents = rev.get(held);
        if (!parents) rev.set(held, (parents = []));
        parents.push(node);
        if (!visited.has(held)) {
          visited.add(held);
          stack.push(held);
        }
      }
    }
  }
  if (seeds.size === 0) return value;

  // Phase 2: reverse BFS from `seeds` to find every object that reaches state.
  const dirty = new Set<object>(seeds);
  const queue = [...dirty];
  for (let i = 0; i < queue.length; i++) {
    const parents = rev.get(queue[i]!);
    if (!parents) continue;
    for (const parent of parents) {
      if (dirty.has(parent)) continue;
      dirty.add(parent);
      queue.push(parent);
    }
  }

  // Phase 3: freeze only `dirty` objects, leaving plain-only subgraphs unchanged.
  const built = new Map<object, object>();
  const build = (current: unknown): unknown => {
    if (metaOf(current)) return frozenSnapshot(current);
    if (!isPlain(current) || Object.isFrozen(current) || !dirty.has(current)) return current;
    const existing = built.get(current);
    if (existing) return existing;

    const out = emptyLike(current);
    const view = DEV ? new Proxy(out, readOnly) : out;
    built.set(current, view);
    for (const key of Reflect.ownKeys(current)) {
      const descriptor = Reflect.getOwnPropertyDescriptor(current, key)!;
      if ('value' in descriptor) descriptor.value = build(descriptor.value);
      Reflect.defineProperty(out, key, descriptor);
    }
    Object.freeze(out);
    return view;
  };
  return build(value) as T;
}

/** Changes whenever anything in or below this proxy changes. */
export function proxyVersion(value: unknown): Signal<number> | undefined {
  return metaOf(value)?.version;
}

/**
 * What changes when one of `keys` of `value` changes, or anything below it: the
 * key's own signal and the version of what it holds. Null when that cannot be
 * told, so that all of `value` has to be followed: an array, a getter or a
 * method (which may read any key), a `$derived` field, a reactive built-in.
 */
export function keySources(value: unknown, keys: readonly string[]): Signal<unknown>[] | null {
  const meta = metaOf(value);
  if (!meta || Array.isArray(meta.target)) return null;
  const out: Signal<unknown>[] = [];
  const below = (held: unknown) => {
    const version = metaOf(held)?.version;
    if (version) out.push(version);
  };
  for (const key of keys) {
    if (meta.fields) {
      const source = meta.fields.get(key);
      if (!(source instanceof FieldSignal)) return null;
      out.push(source);
      below(source.peek());
      continue;
    }
    const descriptor = Reflect.getOwnPropertyDescriptor(meta.target, key);
    if (descriptor ? !('value' in descriptor) || typeof descriptor.value === 'function' : key in meta.target) {
      return null;
    }
    const s = propSignal(meta, key);
    out.push(s);
    // Made a proxy now, so that a change inside it can be heard.
    if (descriptor) below(child(meta, key));
  }
  return out;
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

// Class instances

/**
 * What render sees of a class instance. A copy would lose its `#private` members,
 * so this reads and writes the instance itself. What changes with each version is
 * its identity, which React Compiler and `memo` compare.
 */
function instanceView(meta: Meta): object {
  const bound = new Map<PropertyKey, unknown>();
  return new Proxy(meta.target, {
    get(target, key) {
      if (key === META) return meta;
      const value = Reflect.get(target, key, target);
      // Methods run on the instance, where `#private` members are.
      if (typeof value !== 'function' || key === 'constructor') return value;
      if (Object.prototype.hasOwnProperty.call(target, key)) return value;
      let method = bound.get(key);
      if (!method) bound.set(key, (method = value.bind(target)));
      return method;
    },
    set: (target, key, value) => Reflect.set(target, key, value, target),
  });
}

function instanceMeta(instance: object): Meta {
  if (Object.prototype.hasOwnProperty.call(instance, META)) return metaOf(instance)!;
  if (DEV && rendering()) {
    const name = instance.constructor.name;
    throw new Error(
      `re-runes: new ${name}() creates state and was called while a component was rendering, ` +
        `which would create new state on every render. Use useFactory(() => new ${name}()) in ` +
        'the component, or create it at module level.',
    );
  }
  const meta = createMeta(instance, undefined, new Map());
  created(meta);
  Object.defineProperty(instance, META, { value: meta });
  return meta;
}

/**
 * Makes a reactive built-in state, in the way a class with rune fields is: one
 * version for every change, and a new view of it for render after each.
 */
export function reactiveInstance(
  instance: object,
  start?: (update: () => void) => Cleanup | void,
  onChange?: () => void,
  onAttach?: (update: () => void) => void,
) {
  const meta = instanceMeta(instance);
  meta.onChange = onChange;
  // A value from outside, followed only while something listens to the instance.
  if (start) {
    const update = () => batch(() => invalidate(meta));
    meta.version = new WatchedSignal(
      () => start(update),
      onAttach && (() => onAttach(update)),
    );
  }
  return {
    /** Makes what is running depend on every change. */
    watch: () => void meta.version.get(),
    /** Called before a change: throws where shared state must not change. */
    check: () => checkWrite(meta),
    /** Called after a change. */
    changed: () => invalidate(meta),
    hold: (value: unknown) => link(value, meta),
    drop: (value: unknown) => unlink(value, meta),
  };
}

class FieldSignal<T> extends Signal<T> {
  constructor(
    private readonly meta: Meta,
    value: T,
    private readonly deep: boolean,
  ) {
    super(deep ? proxy(unview(value) as T) : value);
    link(this.peek(), meta);
  }

  override get(): T {
    const value = super.get();
    if (DEV && rendering() && !currentObserver()) {
      readHook?.(this.meta, this);
      checkHeld(this.meta.target);
    }
    return this.deep && snapshotMode() ? frozenSnapshot(value) : value;
  }

  override set(next: T): T {
    const value = this.deep ? proxy(unview(next) as T) : next;
    checkWrite(this.meta);
    const previous = this.peek();
    if (Object.is(previous, value)) return next;
    batch(() => {
      unlink(previous, this.meta);
      link(value, this.meta);
      super.set(value);
      invalidate(this.meta);
    });
    return next;
  }
}

function addField<T>(instance: object, name: string, value: T, deep: boolean): Signal<T> {
  const meta = instanceMeta(instance);
  const source = new FieldSignal(meta, value, deep);
  if (!name.startsWith('#')) meta.fields!.set(name, source);
  nameSource(source, () => [name, snapshot(source.peek())]);
  return source;
}

/** A `$state` field. */
export function field<T>(instance: object, name: string, value: T): Signal<T> {
  return addField(instance, name, value, true);
}

/** A `$state.raw` field. */
export function rawField<T>(instance: object, name: string, value: T): Signal<T> {
  return addField(instance, name, value, false);
}

/** A `$derived` field. */
export function derivedField<T>(instance: object, name: string, fn: () => T) {
  const meta = instanceMeta(instance);
  const live = computed(fn);
  const render = computed(() => withSnapshots(() => frozenView(live.get())));
  const source = {
    get: () => {
      if (DEV && rendering() && !currentObserver()) checkHeld(instance);
      return snapshotMode() ? render.get() : live.get();
    },
    peek: () => live.peek(),
    set: <V>(next: V): V => {
      checkWrite(meta);
      batch(() => {
        const version = live.version;
        live.set(unview(next) as never);
        if (live.version !== version) invalidate(meta);
      });
      return next;
    },
  };
  if (!name.startsWith('#')) meta.fields!.set(name, source);
  return source;
}

/** In development: instances found in a plain field, by the meta of each. */
const heldPlainly = new WeakSet<Meta>();
const checkedHolders = new WeakSet<object>();

const className = (value: object): string | undefined =>
  (Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null)?.constructor?.name || undefined;

/**
 * In development, warns once for each instance with state that `holder` keeps in
 * a plain field. A component follows an instance through rune fields only, so it
 * would not update when that instance changes.
 */
export function checkHeld(holder: unknown): void {
  if (!DEV || typeof holder !== 'object' || holder === null) return;
  const target = unview(holder) as Record<string, unknown>;
  if (isPlain(target) || checkedHolders.has(target)) return;
  checkedHolders.add(target);
  for (const key of Object.keys(target)) {
    const meta = metaOf(target[key]);
    if (!meta?.fields) continue;
    heldPlainly.add(meta);
    const owner = className(target) ?? 'an object';
    const kind = className(meta.target) ?? 'an instance';
    console.warn(
      `re-runes: \`${owner}.${key}\` holds a ${kind} in a plain field, so a component that reads ` +
        `the ${kind} through it, or a $derived field or getter that does, will not update when it ` +
        `changes. Declare the field with $state.raw: \`${key} = $state.raw(…)\`, or ` +
        `\`this.${key} = $state.raw(…)\` in the constructor. See docs/classes.md.`,
    );
  }
}

/** Whether a read of `owner` was already named by checkHeld. */
export function isHeldPlainly(owner: object): boolean {
  return heldPlainly.has(owner as Meta);
}

/** Whether `value` is an instance of a class with rune fields, or a view of one. */
export function isInstance(value: unknown): boolean {
  return metaOf(value)?.fields !== undefined;
}

/** An initial value that a component computes once, not on every render. */
export class Lazy<T> {
  constructor(readonly create: () => T) {}
}

export function lazy<T>(create: () => T): T {
  // Typed as what it stands for, which is what the rune hooks take.
  return new Lazy(create) as T;
}
