// What the compiled code of a server build imports instead of `ref`, `shallowRef` and `reactive`
// from `vue`: the same, with a check on every write. State that was made before any request
// (in a module) is shared by every request, and a write to it while a request renders is refused
// (`@re-runes/core`, `guard.ts`). A request is rendering while a component is: Vue knows the
// instance that runs `setup` and `render`. In the browser nothing here is used: the plugin picks
// this module only for the server build.

import { checkWrite, created, inherit, setServerRenderCheck } from '@re-runes/core';
import { customRef, getCurrentInstance, reactive as vueReactive, isReactive, type Ref, type ShallowRef, type UnwrapNestedRefs } from 'vue';

export { computed, markRaw } from 'vue';

setServerRenderCheck(() => getCurrentInstance() !== null);

const views = new WeakMap<object, object>();
const COLLECTION_WRITES = new Set(['set', 'add', 'delete', 'clear']);

/** Vue's reactive object, with a check on a write. Nested objects are checked when they are first reached. */
function guard<T extends object>(inner: T, parent?: object): T {
  const known = views.get(inner);
  if (known) return known as T;
  const collection = inner instanceof Map || inner instanceof Set || inner instanceof WeakMap || inner instanceof WeakSet;
  const view: T = new Proxy(inner, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (typeof value === 'function' && collection) {
        return COLLECTION_WRITES.has(key as string)
          ? (...args: unknown[]) => {
              checkWrite(view);
              return Reflect.apply(value, target, args);
            }
          : value.bind(target);
      }
      return value !== null && typeof value === 'object' && isReactive(value) ? guard(value, view) : value;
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
  });
  views.set(inner, view);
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
  return handle(initial, (value) => (value !== null && typeof value === 'object' ? (reactive(value as object) as T) : value));
}

export function shallowRef<T>(initial: T): ShallowRef<T> {
  return handle(initial, (value) => value) as ShallowRef<T>;
}
