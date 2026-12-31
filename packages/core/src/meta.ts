// The bookkeeping that each proxy and each instance with rune fields carries.

import type { Signal } from './graph';

export const META: unique symbol = Symbol('re-runes.meta');

export interface Meta {
  /** Tells it from what an object answers that has something for every key (`metaOf`). */
  is: typeof META;
  /** Our own copy of the object, with children proxied in place on first read.
   *  For a class instance, the instance itself. */
  target: object;
  /** What state holds: the proxy, or the instance. */
  self: object;
  ref: WeakRef<Meta>;
  props: Map<PropertyKey, Signal<number>>;
  /** Changes when a key comes or goes. Made when the keys are first followed. */
  keys: Signal<number> | undefined;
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
  /**
   * The fields that what they hold is followed through once a component has read them while rendering:
   * a `#private` one that held an instance, and any that held a plain object with getters.
   */
  hidden?: Set<{ peek(): unknown }>;
  /** For the plain objects with getters in those: the version of what the getters read that `version` is up to date with. */
  heard?: WeakMap<object, number>;
  /** Called after each change of this object or anything below it. */
  onChange?: () => void;
}

/**
 * The bookkeeping of a proxy or an instance. Any object is asked, also one of the app that is a `Proxy` of its
 * own: it may refuse a symbol (Vitest's stand-in for a CSS module, or for a mocked module), or answer it with
 * something, as it does any key (a deep mock). Neither is state.
 */
export function metaOf(value: unknown): Meta | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const meta = (value as { [META]?: Meta })[META];
    return meta?.is === META ? meta : undefined;
  } catch {
    return undefined;
  }
}

/** The state each frozen snapshot was taken of. */
export const frozenFrom = new WeakMap<object, Meta>();

/** The instance itself, for a view of it: state never holds views. */
export function unview(value: unknown): unknown {
  const meta = metaOf(value);
  return meta?.fields ? meta.target : value;
}

/**
 * The state itself, for a view of it: of an instance, or of a proxy (Angular's, which answers `META`).
 * Proxies hold no views. An object that only has state as its prototype (it reads `META` through
 * the chain) is not a view: its prototype is not the state's.
 */
export function unwrap(value: unknown): unknown {
  const meta = metaOf(value);
  if (!meta || Object.getPrototypeOf(value) !== Object.getPrototypeOf(meta.target)) return value;
  return meta.fields ? meta.target : meta.self;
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

export function emptyLike(source: object): object {
  return Array.isArray(source)
    ? new Array(source.length)
    : Object.create(Object.getPrototypeOf(source));
}
