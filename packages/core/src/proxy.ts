// Deep reactive proxies for plain objects and arrays, and the fields of class
// instances, plus the two kinds of copies made from them: `snapshot` (for users)
// and `frozenSnapshot` (for render).

import {
  type Cleanup,
  Computed,
  Signal,
  Source,
  WatchedSignal,
  batch,
  computed,
  currentEpoch,
  currentObserver,
  enqueue,
  hasRead,
  isTracking,
  KeySource,
  signal,
  untrack,
} from './graph';
import { SERVER, checkWrite, created, inherit, isShared } from './guard';
import { META, emptyLike, frozenFrom, isPlain, metaOf, stateOf, unview, unwrap, type Meta } from './meta';
export { META, emptyLike, isPlain, stateOf, unview, unwrap } from './meta';
import { snapshot } from './snapshot';
export { COPY, snapshot } from './snapshot';
import { readHook, rendering, snapshotMode, withSnapshots, type ReadKey } from './render-mode';
export { setRenderCheck, setReadHook, snapshotMode, withSnapshots, type ReadKey } from './render-mode';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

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

/**
 * Whether a read of `key` of `owner` (as given to the read hook) is followed by
 * something in one of `seen`: the key's own signal, or the deep version of the
 * object or of any object above it, also through a computed in `seen` that read it
 * (what a component follows of a plain object that holds state). A read of an instance
 * that runs while followed is followed if anything does: a child that renders alone gets
 * a new view of it from the parent that follows it.
 */
export function isFollowed(owner: object, key: ReadKey, seen: readonly Map<unknown, number>[]): boolean {
  const meta = owner as Meta;
  const own = typeof key === 'object' ? key : meta.props.get(key);
  const among = (held: { has(source: unknown): boolean }) =>
    (own !== undefined && held.has(own)) || visitAncestors(meta, (m) => held.has(m.version));
  return (
    seen.some(among) ||
    among(readBy(seen)) ||
    (own === meta.version && visitAncestors(meta, (m) => m.version.subs.size > 0))
  );
}

/** What the computeds in `seen` read, however deep. */
function readBy(seen: readonly Map<unknown, number>[]): Set<unknown> {
  const out = new Set<unknown>();
  const visit = (sources: Iterable<unknown>) => {
    for (const source of sources) {
      if (out.has(source)) continue;
      out.add(source);
      if (source instanceof Computed) visit(source.deps.keys());
    }
  };
  for (const held of seen) visit(held.keys());
  return out;
}

/** What a read names, for a message. */
export function readName(owner: object, key: ReadKey): string {
  if (key === (owner as Meta).version) return className((owner as Meta).target) ?? 'an instance';
  if (typeof key === 'object') return describeSource(key)?.[0] ?? 'a field';
  return String(key);
}

// Copying keeps the caller's object (a prop, say, or a frozen snapshot) unchanged. What is state
// already goes to `held`, once for each key that has it.
function copy(source: object, held: unknown[]): object {
  const target = emptyLike(source);
  for (const key of Reflect.ownKeys(source)) {
    if (key === 'length' && Array.isArray(source)) continue;
    const descriptor = Reflect.getOwnPropertyDescriptor(source, key)!;
    if ('value' in descriptor) {
      const value = unwrap(descriptor.value);
      if (metaOf(value)) held.push(value);
      // By far the most: a write costs a fraction of a definition. Not where a prototype has the key, as `__proto__`.
      if (descriptor.enumerable && !(key in target)) {
        (target as Record<PropertyKey, unknown>)[key] = value;
        continue;
      }
      descriptor.writable = true;
      descriptor.value = value;
    }
    descriptor.configurable = true;
    Reflect.defineProperty(target, key, descriptor);
  }
  return target;
}

function bump(s: Signal<number> | undefined): void {
  s?.set(s.peek() + 1);
}

class PropSignal extends KeySource {
  private unwatchedAt = -1;

  constructor(
    private readonly props: Map<PropertyKey, Signal<number>>,
    private readonly key: PropertyKey,
    private readonly metaVersion: Signal<number>,
  ) {
    super();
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

function propSignal(meta: Meta, key: PropertyKey): PropSignal {
  let s = meta.props.get(key);
  if (!s) {
    meta.props.set(key, (s = new PropSignal(meta.props, key, meta.version)));
    nameSource(s, () => [String(key), snapshot(Reflect.get(meta.target, key))]);
  }
  return s as PropSignal;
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
      `Reactive${kind} from the "/reactivity" entry of your re-runes package, or assign a new ${kind} to change it.`,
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
function child(meta: Meta, key: PropertyKey, descriptor = Reflect.getOwnPropertyDescriptor(meta.target, key)!): unknown {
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
  if (!isTracking()) return;
  if (!meta.keys) {
    meta.keys = signal(0);
    nameSource(meta.keys, () => ['keys', Reflect.ownKeys(meta.target)]);
  }
  meta.keys.get();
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
  const state = unwrap(stateOf(value));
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

/** One object for each proxy, with its traps on the prototype: closures would be six more for each. */
class Handler implements ProxyHandler<object> {
  constructor(private readonly meta: Meta) {}

  get(target: object, key: PropertyKey, receiver: unknown): unknown {
    const { meta } = this;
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
    const value = child(meta, key, descriptor);
    if (!snapshotMode()) return value;
    if (DEV) readHook?.(meta, key);
    return frozenSnapshot(value);
  }

  has(target: object, key: PropertyKey): boolean {
    const { meta } = this;
    trackKeys(meta);
    return Reflect.has(target, key);
  }

  ownKeys(target: object): (string | symbol)[] {
    const { meta } = this;
    trackKeys(meta);
    return Reflect.ownKeys(target);
  }

  getOwnPropertyDescriptor(target: object, key: PropertyKey): PropertyDescriptor | undefined {
    const { meta } = this;
    // A proxy of this one that gives a key has the engine ask for this too, to check the value.
    // Whoever read the key hears of its descriptor, so another key that comes is not its concern.
    const own = meta.props.get(key);
    if (!own || !hasRead(own)) trackKeys(meta);
    return Reflect.getOwnPropertyDescriptor(target, key);
  }

  // Writing must not subscribe the writer; the work happens in defineProperty.
  set(target: object, key: PropertyKey, value: unknown, receiver: unknown): boolean {
    return batch(() => untrack(() => Reflect.set(target, key, value, receiver)));
  }

  defineProperty(target: object, key: PropertyKey, descriptor: PropertyDescriptor): boolean {
    const { meta } = this;
    checkWrite(meta);
    const existed = Reflect.getOwnPropertyDescriptor(target, key);
    const oldValue = existed?.value;
    const oldLength = Array.isArray(target) ? target.length : 0;
    const kept =
      'value' in descriptor ? { ...descriptor, value: unwrap(descriptor.value) } : descriptor;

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
  }

  deleteProperty(target: object, key: PropertyKey): boolean {
    const { meta } = this;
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
  }

  preventExtensions(): boolean {
    return false;
  }

  setPrototypeOf(): boolean {
    return false;
  }
}

/**
 * The version of a class instance. What the instance holds in its rune fields and runs while it is
 * followed (`resource()`, `MediaQuery`, or a class that holds one) runs while this is followed too:
 * a component that reads the instance follows what it holds, though it reads the held one only
 * through it. It is the same for what those hold, however deep. Only rune fields count: a derived
 * field is not computed here, and an instance inside an array is not seen. A `#private` field counts
 * once a component has read it while rendering (through a getter or a method): only then does
 * something outside the class show what it holds.
 *
 * A plain object with getters in a rune field (a value that `createSubscriber` follows, a factory's
 * object) is followed as a component follows one of a module: by what its getters read. That is once
 * a component has read the field while rendering, whether it is private or not. Nothing links such an
 * object to the instance, so a change of what they read is passed on from here.
 */
class HoldingSignal extends Signal<number> {
  private readonly relay = { notify() {} };
  private held = new Set<Source<unknown>>();
  /** The objects with getters among them. */
  private outside: Outside = [];
  private checkedAt = -1;
  /** Hears of a change of what the getters read, and tells the instances once the batch is done. */
  private readonly outsideRelay = {
    queued: false,
    notify() {
      enqueue(this);
    },
    flush: () => {
      this.outsideRelay.queued = false;
      passOn(this.outside);
    },
  };

  constructor(private readonly meta: () => Meta) {
    super(0);
  }

  /** Follows what is held now: new ones first, so that one that stays is not stopped and started. */
  follow(): void {
    if (this.subs.size === 0) return;
    const now = new Set<Source<unknown>>();
    this.outside = [];
    collectHeld(this.meta(), new Set(), now, this.outside);
    for (const [view] of this.outside) now.add(view);
    for (const source of now) {
      if (this.held.has(source)) continue;
      // Its getters are read first: what they read is what it subscribes to.
      source.refresh();
      source.subscribe(this.relayOf(source));
      this.held.add(source);
    }
    for (const source of this.held) {
      if (now.has(source)) continue;
      this.held.delete(source);
      source.unsubscribe(this.relayOf(source));
    }
    // What changed between the render and now.
    passOn(this.outside);
  }

  /** While nobody follows the instance, a change of what the getters read is found when it is read again. */
  override refresh(): void {
    if (!readsOutside || this.subs.size > 0 || this.checkedAt === currentEpoch()) return;
    const outside: Outside = [];
    collectHeld(this.meta(), new Set(), new Set(), outside);
    passOn(outside, true);
    this.checkedAt = currentEpoch();
  }

  /** A new version that nobody is told of. */
  renew(): void {
    this.bumpVersion();
  }

  private relayOf(source: Source<unknown>) {
    return source instanceof Computed ? this.outsideRelay : this.relay;
  }

  private release(): void {
    const { held } = this;
    this.held = new Set();
    this.outside = [];
    let failure: { error: unknown } | null = null;
    for (const source of held) {
      try {
        source.unsubscribe(this.relayOf(source));
      } catch (error) {
        failure ??= { error };
      }
    }
    if (failure) throw failure.error;
  }

  protected override watched(): void {
    try {
      this.follow();
    } catch (error) {
      try {
        this.release();
      } catch {
        // The first error is the one to report.
      }
      throw error;
    }
  }

  protected override unwatched(): void {
    this.release();
  }
}

/** Plain objects with getters, by what these read, each with the instance that holds it. */
type Outside = [view: Computed<object>, holder: Meta][];

/** Whether a component has read such an object of an instance. In most apps none has, and nothing is looked for. */
let readsOutside = false;

/**
 * Gives the holders of what has changed a new version, so that render gets a new view of them. In
 * silence when nobody follows them: that may be in the middle of a render.
 */
function passOn(outside: Outside, silent = false): void {
  if (outside.length === 0) return;
  batch(() => {
    for (const [view, holder] of outside) {
      view.refresh();
      const heard = (holder.heard ??= new WeakMap());
      const before = heard.get(view);
      if (before === view.version) continue;
      heard.set(view, view.version);
      if (before === undefined) continue;
      if (!silent) {
        invalidate(holder);
        continue;
      }
      visitAncestors(holder, (meta) => {
        meta.frozen = null;
        if (meta.version instanceof HoldingSignal) meta.version.renew();
        return false;
      });
    }
  });
}

/** Whether a plain object has getters, itself or in a plain object in it. Nothing in it is watched, so it is looked at once. */
const withGetters = new WeakMap<object, boolean>();

function hasGetters(value: unknown): value is object {
  if (!isPlain(value) || Array.isArray(value) || metaOf(value)) return false;
  const known = withGetters.get(value);
  if (known !== undefined) return known;
  // In a cycle, the object that is being looked into adds nothing.
  withGetters.set(value, false);
  const found = Object.keys(value).some((key) => {
    const descriptor = Reflect.getOwnPropertyDescriptor(value, key)!;
    return descriptor.get !== undefined || hasGetters(descriptor.value);
  });
  withGetters.set(value, found);
  return found;
}

const getterViews = new WeakMap<object, Computed<object>>();

/** Changes when anything changes that the getters of `value` read, or state that they give. */
function getterView(value: object): Computed<object> {
  let view = getterViews.get(value);
  if (!view) {
    view = computed(() => {
      withSnapshots(() => readGetters(value, new Set()));
      // A new one, so that each change of what was read is a new version.
      return {};
    });
    getterViews.set(value, view);
  }
  return view;
}

function readGetters(value: object, seen: Set<object>): void {
  if (seen.has(value)) return;
  seen.add(value);
  for (const key of Object.keys(value)) {
    const descriptor = Reflect.getOwnPropertyDescriptor(value, key)!;
    if (!descriptor.get) {
      if (hasGetters(descriptor.value)) readGetters(descriptor.value, seen);
      continue;
    }
    try {
      frozenView((value as Record<string, unknown>)[key]);
    } catch {
      // Whoever reads this one gets the error. What it read before that counts.
    }
  }
}

/** Counts the reads by a computed of a field that a render has to mark (`isUnread`). */
let computedReads = 0;

/** The instances with a field that a render marked, until the next commit. Weakly: it may not come. */
const readHidden = new Set<WeakRef<Meta>>();

/**
 * Whether `field` is not marked, and holds what is followed only once a render has read it: an instance in
 * a `#private` field, or a plain object with getters. A server has no commits.
 */
function isUnread(field: FieldSignal<unknown>): boolean {
  if (SERVER || field.meta.hidden?.has(field)) return false;
  const value = field.peek();
  return (field.isPrivate && metaOf(value)?.fields !== undefined) || hasGetters(value);
}

/**
 * Notes that a render read such a field. The mark stays, also of a render that was thrown away
 * and for a component that does not read it: what is marked is started only by a commit, and only
 * while the instance is followed. React Compiler may skip the read the next time, so it is not taken
 * back.
 */
function markRead(field: FieldSignal<unknown>): void {
  (field.meta.hidden ??= new Set()).add(field);
  const value = field.peek();
  if (hasGetters(value)) {
    readsOutside = true;
    // What this render shows is what the version of the instance stands for.
    passOn([[getterView(value), field.meta]], true);
  }
  readHidden.add(field.meta.ref);
  Source.afterSubscribe = followRead;
}

/**
 * Whoever follows a holder already, maybe through a computed, now runs what it holds in the marked
 * fields too. The one that subscribes may have nothing to do with them, so it hears of no error.
 */
function followRead(): void {
  if (rendering()) return;
  Source.afterSubscribe = null;
  const refs = [...readHidden];
  readHidden.clear();
  for (const ref of refs) {
    const meta = ref.deref();
    if (meta) refollow(meta, (error) => console.error(error));
  }
}

/**
 * The versions that run while followed, of the instances held in the rune fields of `meta`, however deep.
 * To `outside` go the plain objects with getters in the fields that a render has read.
 */
function collectHeld(meta: Meta, seen: Set<Meta>, out: Set<Source<unknown>>, outside: Outside): void {
  if (seen.has(meta)) return;
  seen.add(meta);
  for (const source of new Set([...(meta.fields?.values() ?? []), ...(meta.hidden ?? [])])) {
    if (!(source instanceof FieldSignal)) continue;
    const value: unknown = source.peek();
    const held = metaOf(value);
    if (held?.fields) {
      if (held.version instanceof WatchedSignal) out.add(held.version);
      collectHeld(held, seen, out, outside);
    } else if (meta.hidden?.has(source) && hasGetters(value)) {
      outside.push([getterView(value), meta]);
    }
  }
}

/** After a rune field was set to or from an instance or an object with getters: the holders of it, and theirs, follow what they hold now. */
function refollow(meta: Meta, onError?: (error: unknown) => void): void {
  visitAncestors(meta, (holder) => {
    try {
      if (holder.version instanceof HoldingSignal) holder.version.follow();
    } catch (error) {
      if (!onError) throw error;
      onError(error);
    }
    return false;
  });
}

function createMeta(
  target: object,
  seen?: WeakMap<object, WeakRef<Meta>>,
  fields?: Map<string, { get(): unknown; peek(): unknown }>,
): Meta {
  const meta: Meta = {
    is: META,
    target,
    self: target,
    ref: undefined as unknown as WeakRef<Meta>,
    props: new Map(),
    keys: undefined,
    version: fields ? new HoldingSignal(() => meta) : signal(0),
    parents: new Map(),
    frozen: null,
    seen,
    fields,
  };
  meta.ref = new WeakRef(meta);
  return meta;
}

function createProxy(source: object, up?: Meta): object {
  const held: unknown[] = [];
  const target = copy(source, held);
  const seen = up ? up.seen! : new WeakMap<object, WeakRef<Meta>>();
  const meta = createMeta(target, seen);
  meta.root = up ? up.root! : meta.ref;
  if (up) inherit(up, meta);
  else created(meta);
  nameSource(meta.version, () => ['anything inside', snapshot(meta.self)]);
  // Proxies that were already inside the source object.
  for (const value of held) link(value, meta);
  meta.self = new Proxy(meta.target, new Handler(meta));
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
 *
 * `plain` keeps the lists that hold none, by their length, so that they are not looked through again. An object in it
 * (with -1) is one that whoever put it there knows to stay as it is.
 */
export function frozenView<T>(value: T, plain?: WeakMap<object, number>): T {
  if (metaOf(value)) return frozenSnapshot(value) as T;
  // Frozen already: snapshots are.
  if (!isPlain(value) || Object.isFrozen(value)) return value;
  const isKnown = (held: object) => plain?.get(held) === (Array.isArray(held) ? held.length : -1);
  if (isKnown(value)) return value;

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
      } else if (isPlain(held) && !Object.isFrozen(held) && !isKnown(held)) {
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
  const keep = (dirty?: Set<object>) => {
    for (const held of plain ? visited : []) if (Array.isArray(held) && !dirty?.has(held)) plain!.set(held, held.length);
  };
  if (seeds.size === 0) {
    keep();
    return value;
  }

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

  keep(dirty);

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

/** A collection that tells for a key what to follow, and what it holds for it. Null for one of an app's own class. */
export const ASKED = Symbol('asked');
export interface AsksKeys {
  [ASKED](keys: readonly unknown[], size: boolean): [Source<unknown>, unknown][] | null;
}

/**
 * What changes when one of `keys` of `value` changes, or anything below it: the
 * key's own signal and the version of what it holds. Null when that cannot be
 * told, so that all of `value` has to be followed: an array, a getter or a
 * method (which may read any key), a `$derived` field, a reactive built-in.
 * `asked` is what its `get` and `has` are called with, if that is all that they
 * are for: a `ReactiveMap` or a `ReactiveSet` has a source for each.
 */
export function keySources(
  value: unknown,
  keys: readonly unknown[],
  asked?: readonly unknown[],
): Source<unknown>[] | null {
  const meta = metaOf(value);
  if (!meta || Array.isArray(meta.target)) return null;
  const out: Source<unknown>[] = [];
  const below = (held: unknown) => {
    const version = metaOf(held)?.version;
    if (version) out.push(version);
    // What its getters read. A server renders once, and follows nothing.
    else if (!SERVER && hasGetters(held)) out.push(getterView(held));
  };
  if (ASKED in meta.target) {
    if (!asked || !keys.every((key) => key === 'get' || key === 'has' || key === 'size')) return null;
    const sources = (meta.target as AsksKeys)[ASKED](asked, keys.includes('size'));
    for (const [source, held] of sources ?? []) {
      out.push(source);
      below(held);
    }
    return sources && out;
  }
  for (const given of keys) {
    // An object would be made a text here, and once more where it is used.
    if (typeof given === 'object' || typeof given === 'function' || typeof given === 'symbol') return null;
    const key = String(given);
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
    out.push(propSignal(meta, key).asked(meta.props));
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

function instanceMeta(instance: object, mayRender = false): Meta {
  if (Object.prototype.hasOwnProperty.call(instance, META)) return metaOf(instance)!;
  if (DEV && !mayRender && rendering()) {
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
  /** The instance may be made while a component renders (once per request, on the server). */
  mayRender = false,
) {
  const meta = instanceMeta(instance, mayRender);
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
    watch: () => {
      meta.version.get();
      if (DEV && start && rendering() && !currentObserver()) readHook?.(meta, meta.version);
    },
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
    readonly meta: Meta,
    value: T,
    private readonly deep: boolean,
    readonly isPrivate: boolean,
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
    if (typeof value === 'object' && value !== null && isUnread(this)) {
      const observer = currentObserver();
      if (observer instanceof Computed) computedReads++;
      else if (!observer && rendering()) markRead(this);
    }
    // An instance in a `$state.raw` field is seen by its version too, so that what a compiled
    // component computes from it is computed again when it changes.
    return (this.deep || metaOf(value)?.fields !== undefined) && snapshotMode() ? frozenSnapshot(value) : value;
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
      if ([previous, value].some((held) => metaOf(held) || hasGetters(held))) refollow(this.meta);
    });
    return next;
  }
}

function addField<T>(instance: object, name: string, value: T, deep: boolean): Signal<T> {
  const meta = instanceMeta(instance);
  const isPrivate = name.startsWith('#');
  const source = new FieldSignal(meta, value, deep, isPrivate);
  if (!isPrivate) meta.fields!.set(name, source);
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
  // The `computedReads` when a render last looked for what this reads.
  let lookedAt = 0;
  const source = {
    get: () => {
      if (DEV && rendering() && !currentObserver()) checkHeld(instance);
      const value = snapshotMode() ? render.get() : live.get();
      // The component follows the instance, not this, so what is read here has to run through it.
      if (lookedAt !== computedReads && !currentObserver() && rendering()) {
        lookedAt = computedReads;
        for (const read of readBy([live.deps])) if (read instanceof FieldSignal && isUnread(read)) markRead(read);
      }
      return value;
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
