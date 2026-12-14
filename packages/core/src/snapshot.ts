// `$state.snapshot`: a deep, mutable, plain copy of state.

import { emptyLike, isPlain, metaOf, unview, type Meta } from './meta';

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
